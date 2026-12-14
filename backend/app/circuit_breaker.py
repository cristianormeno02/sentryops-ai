"""Patrón Circuit Breaker (CLOSED / OPEN / HALF_OPEN) para resiliencia ante fallos del LLM."""

import time
from enum import Enum
from threading import Lock


class CircuitState(str, Enum):
    CLOSED = "CLOSED"
    OPEN = "OPEN"
    HALF_OPEN = "HALF_OPEN"


class CircuitBreaker:
    """Controlador de circuito con soporte para simulación en vivo de HTTP 429."""

    def __init__(self, failure_threshold: int = 3, recovery_seconds: int = 30) -> None:
        self.failure_threshold = max(1, failure_threshold)
        self.recovery_seconds = max(5, recovery_seconds)
        self._lock = Lock()
        self._state = CircuitState.CLOSED
        self._failure_count = 0
        self._opened_at: float | None = None
        self._last_error: str | None = None
        self._simulated_outage: bool = False
        self._simulated_reason: str = "Simulación de HTTP 429 Rate Limit"

    def is_call_allowed(self) -> tuple[bool, CircuitState]:
        """Determina si se permite invocar a la API externa de IA."""
        with self._lock:
            if self._simulated_outage:
                self._state = CircuitState.OPEN
                if self._opened_at is None:
                    self._opened_at = time.monotonic()
                return False, self._state

            if self._state == CircuitState.CLOSED:
                return True, self._state

            if self._state == CircuitState.OPEN:
                elapsed = time.monotonic() - (self._opened_at or 0.0)
                if elapsed >= self.recovery_seconds:
                    self._state = CircuitState.HALF_OPEN
                    return True, self._state
                return False, self._state

            # HALF_OPEN: permite sondeo de recuperación
            return True, self._state

    def record_success(self) -> None:
        """Restablece el circuito a estado CLOSED tras una respuesta válida del LLM."""
        with self._lock:
            self._state = CircuitState.CLOSED
            self._failure_count = 0
            self._opened_at = None
            self._last_error = None

    def record_failure(self, error_message: str) -> CircuitState:
        """Registra un fallo de red/timeout/HTTP 429 y abre el circuito al alcanzar el umbral."""
        with self._lock:
            self._failure_count += 1
            self._last_error = error_message
            if self._state == CircuitState.HALF_OPEN or self._failure_count >= self.failure_threshold:
                self._state = CircuitState.OPEN
                self._opened_at = time.monotonic()
            return self._state

    def set_simulated_outage(self, enabled: bool, reason: str = "Simulación HTTP 429 Rate Limit") -> None:
        """Activa o desactiva la simulación en vivo de caída del proveedor de IA."""
        with self._lock:
            self._simulated_outage = enabled
            self._simulated_reason = reason
            if enabled:
                self._state = CircuitState.OPEN
                self._opened_at = time.monotonic()
                self._failure_count = self.failure_threshold
                self._last_error = reason
            else:
                self._state = CircuitState.CLOSED
                self._failure_count = 0
                self._opened_at = None
                self._last_error = None

    def status_snapshot(self) -> dict:
        """Retorna telemetría actual del Circuit Breaker."""
        with self._lock:
            remaining_recovery = 0
            if self._state == CircuitState.OPEN and self._opened_at is not None and not self._simulated_outage:
                remaining_recovery = max(0, int(self.recovery_seconds - (time.monotonic() - self._opened_at)))
            return {
                "state": self._state.value,
                "failure_count": self._failure_count,
                "failure_threshold": self.failure_threshold,
                "recovery_seconds": self.recovery_seconds,
                "remaining_recovery_seconds": remaining_recovery,
                "simulated_outage": self._simulated_outage,
                "last_error": self._last_error,
            }
