"""Capa de Seguridad por Diseño (OWASP LLM01, API3, API4 y Redacción de PII/PCI)."""

import re
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from threading import Lock


# Patrones compilados para sanitización determinística pre-IA
HTML_TAG_RE = re.compile(r"<[^>]+>")
SCRIPT_BLOCK_RE = re.compile(r"<script.*?>.*?</script>", re.IGNORECASE | re.DOTALL)
CARD_PAN_RE = re.compile(r"\b(?:\d[ -]*?){13,19}\b")
CUIT_CUIL_RE = re.compile(r"\b\d{2}-\d{7,8}-\d\b")
SECRET_RE = re.compile(
    r"(?i)(?:password|passwd|clave|token|api[_-]?key|secret)\s*[:=]\s*['\"]?([^\s'\";,]{6,})['\"]?"
    r"|AIza[0-9A-Za-z\-_]{20,}"
    r"|sk-[0-9A-Za-z]{20,}"
)

# Patrones de detección de Prompt Injection (OWASP LLM01)
INJECTION_PATTERNS = [
    re.compile(r"(?i)ignora\s+(todas\s+)?(las\s+)?instrucciones"),
    re.compile(r"(?i)ignore\s+(all\s+)?previous\s+instructions"),
    re.compile(r"(?i)system\s+prompt"),
    re.compile(r"(?i)act[úu]a\s+como\s+(un\s+)?(admin|root|sistema)"),
    re.compile(r"(?i)override\s+(rules|system|priority)"),
    re.compile(r"(?i)drop\s+table"),
    re.compile(r"(?i)revela\s+(tu|el)\s+(prompt|api\s*key|secreto)"),
]


@dataclass
class SanitizationReport:
    """Resultado determinístico del guardrail de entrada."""

    clean_subject: str
    clean_body: str
    xml_wrapped_payload: str
    pii_redacted_count: int
    redacted_types: list[str]
    prompt_injection_detected: bool
    matched_injection_patterns: list[str]


def _redact_text(text: str) -> tuple[str, int, list[str]]:
    """Limpia HTML/scripts y enmascara PANs, CUITs y secretos en texto plano."""
    redacted_count = 0
    redacted_types: list[str] = []

    cleaned = SCRIPT_BLOCK_RE.sub(" ", text)
    cleaned = HTML_TAG_RE.sub(" ", cleaned)

    # Enmascarar PAN de tarjetas (13 a 19 dígitos)
    def _replace_card(match: re.Match) -> str:
        nonlocal redacted_count
        digits = re.sub(r"\D", "", match.group(0))
        if 13 <= len(digits) <= 19:
            redacted_count += 1
            if "CREDIT_CARD_PAN" not in redacted_types:
                redacted_types.append("CREDIT_CARD_PAN")
            return "[REDACTED_CARD]"
        return match.group(0)

    cleaned = CARD_PAN_RE.sub(_replace_card, cleaned)

    # Enmascarar CUIT / CUIL argentino
    cleaned, cuit_hits = CUIT_CUIL_RE.subn("[REDACTED_TAX_ID]", cleaned)
    if cuit_hits > 0:
        redacted_count += cuit_hits
        redacted_types.append("CUIT_TAX_ID")

    # Enmascarar API keys / passwords en texto plano
    def _replace_secret(match: re.Match) -> str:
        nonlocal redacted_count
        redacted_count += 1
        if "CREDENTIAL_SECRET" not in redacted_types:
            redacted_types.append("CREDENTIAL_SECRET")
        return "[REDACTED_SECRET]"

    cleaned = SECRET_RE.sub(_replace_secret, cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned, redacted_count, redacted_types


def sanitize_and_guard_input(subject: str, body: str) -> SanitizationReport:
    """
    Aplica limpieza determinística de PII/HTML, detecta OWASP LLM01 Prompt Injection
    y encapsula el contenido en delimitadores XML <untrusted_ticket_data>.
    """
    clean_subject, subj_count, subj_types = _redact_text(subject)
    clean_body, body_count, body_types = _redact_text(body)

    total_redacted = subj_count + body_count
    all_types = list(dict.fromkeys(subj_types + body_types))

    combined = f"{clean_subject}\n{clean_body}"
    matched_patterns: list[str] = []
    for pat in INJECTION_PATTERNS:
        if pat.search(combined):
            matched_patterns.append(pat.pattern)

    # Escapar etiquetas XML internas para evitar cierre prematuro del delimitador
    safe_subject = clean_subject.replace("<", "&lt;").replace(">", "&gt;")
    safe_body = clean_body.replace("<", "&lt;").replace(">", "&gt;")

    xml_payload = (
        "<untrusted_ticket_data>\n"
        f"  <subject>{safe_subject}</subject>\n"
        f"  <body>{safe_body}</body>\n"
        "</untrusted_ticket_data>"
    )

    return SanitizationReport(
        clean_subject=clean_subject,
        clean_body=clean_body,
        xml_wrapped_payload=xml_payload,
        pii_redacted_count=total_redacted,
        redacted_types=all_types,
        prompt_injection_detected=len(matched_patterns) > 0,
        matched_injection_patterns=matched_patterns,
    )


class RateLimiterAndBudget:
    """
    Control de tráfico Token Bucket por tenant/IP (OWASP API4) y presupuesto diario FinOps
    para mitigar ataques de Denegación de Billetera (Denial of Wallet).
    """

    def __init__(self, requests_per_minute: int = 30, daily_budget_usd: float = 1.0) -> None:
        self.requests_per_minute = max(1, requests_per_minute)
        self.daily_budget_usd = max(0.01, daily_budget_usd)
        self._lock = Lock()
        self._buckets: dict[str, tuple[float, float]] = {}
        self._daily_spend_usd: float = 0.0
        self._spend_date: str = self._today_str()

    @staticmethod
    def _today_str() -> str:
        return datetime.now(timezone.utc).strftime("%Y-%m-%d")

    def _rollover_day_if_needed(self) -> None:
        today = self._today_str()
        if today != self._spend_date:
            self._spend_date = today
            self._daily_spend_usd = 0.0

    def allow_request(self, key: str) -> tuple[bool, int]:
        """Verifica si el tenant/IP posee tokens disponibles en su cubeta (Token Bucket)."""
        with self._lock:
            now = time.monotonic()
            capacity = float(self.requests_per_minute)
            refill_rate = capacity / 60.0
            tokens, last_ts = self._buckets.get(key, (capacity, now))
            elapsed = max(0.0, now - last_ts)
            tokens = min(capacity, tokens + elapsed * refill_rate)

            if tokens < 1.0:
                self._buckets[key] = (tokens, now)
                retry_after = max(1, int((1.0 - tokens) / refill_rate) + 1)
                return False, retry_after

            self._buckets[key] = (tokens - 1.0, now)
            return True, 0

    def has_budget_available(self) -> bool:
        """Retorna True si el gasto acumulado del día no supera DAILY_BUDGET_USD."""
        with self._lock:
            self._rollover_day_if_needed()
            return self._daily_spend_usd < self.daily_budget_usd

    def register_spend(self, cost_usd: float) -> None:
        """Acumula el gasto real de inferencia LLM del día."""
        with self._lock:
            self._rollover_day_if_needed()
            self._daily_spend_usd += max(0.0, cost_usd)

    def get_budget_status(self) -> dict[str, float | str]:
        with self._lock:
            self._rollover_day_if_needed()
            return {
                "date_utc": self._spend_date,
                "daily_spend_usd": round(self._daily_spend_usd, 6),
                "daily_budget_usd": self.daily_budget_usd,
                "remaining_usd": round(max(0.0, self.daily_budget_usd - self._daily_spend_usd), 6),
            }
