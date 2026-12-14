"""Modelos relacionales SQLAlchemy para tickets, eventos de seguridad OWASP y logs de silicio."""

from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, Float, Integer, String, Text

from .database import Base


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


class TicketModel(Base):
    """Registro transaccional principal de tickets procesados por SentryOps AI."""

    __tablename__ = "tickets"

    id = Column(String(32), primary_key=True, index=True)
    tenant_id = Column(String(64), nullable=False, index=True)
    client_name = Column(String(120), nullable=False)
    client_tier = Column(String(32), nullable=False)
    channel = Column(String(40), nullable=False)
    reporter_name = Column(String(100), nullable=False)
    raw_subject = Column(String(200), nullable=False)
    sanitized_preview = Column(Text, nullable=False)

    status = Column(String(40), nullable=False, default="ROUTED_TO_GUARD")
    category = Column(String(48), nullable=False, index=True)
    urgency = Column(String(32), nullable=False)
    confidence_score = Column(Float, nullable=False)

    entities_json = Column(Text, nullable=False)
    summary_json = Column(Text, nullable=False)
    similar_json = Column(Text, nullable=False, default="[]")

    assigned_queue = Column(String(64), nullable=False)
    final_priority = Column(String(32), nullable=False)
    sla_policy = Column(String(64), nullable=False)
    sla_deadline_utc = Column(String(32), nullable=False)

    fallback_applied = Column(Boolean, nullable=False, default=False)
    fallback_reason = Column(String(200), nullable=True)

    pii_redacted_count = Column(Integer, nullable=False, default=0)
    prompt_injection_detected = Column(Boolean, nullable=False, default=False)

    llm_model_used = Column(String(64), nullable=False)
    llm_latency_ms = Column(Integer, nullable=False, default=0)
    prompt_tokens = Column(Integer, nullable=False, default=0)
    completion_tokens = Column(Integer, nullable=False, default=0)
    estimated_cost_usd = Column(Float, nullable=False, default=0.0)

    created_at_utc = Column(String(32), nullable=False, default=utc_now_iso, index=True)


class SecurityEventModel(Base):
    """Registro de auditoría de seguridad OWASP (LLM01, API3, API4, PII)."""

    __tablename__ = "security_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    risk_code = Column(String(32), nullable=False, index=True)
    event_type = Column(String(80), nullable=False)
    detail = Column(Text, nullable=False)
    tenant_id = Column(String(64), nullable=False, index=True)
    action_taken = Column(String(120), nullable=False)
    created_at_utc = Column(String(32), nullable=False, default=utc_now_iso)


class ApiLogModel(Base):
    """Evidencia empírica de silicio: trazas HTTP, latencia en ms y consumo de tokens."""

    __tablename__ = "api_logs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    method = Column(String(12), nullable=False)
    path = Column(String(120), nullable=False)
    http_status = Column(Integer, nullable=False)
    latency_ms = Column(Integer, nullable=False)
    tokens_used = Column(Integer, nullable=False, default=0)
    model_name = Column(String(64), nullable=False)
    payload_preview = Column(Text, nullable=False)
    created_at_utc = Column(String(32), nullable=False, default=utc_now_iso)
