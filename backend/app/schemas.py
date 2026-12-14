"""Esquemas estrictos Pydantic v2 para contratos API, inferencia IA y rutas determinísticas."""

from enum import Enum
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class TicketCategory(str, Enum):
    POS_FISCAL = "POS_FISCAL"
    ERP_CORE = "ERP_CORE"
    ECOMMERCE_SYNC = "ECOMMERCE_SYNC"
    MOBILE_COLLECTOR = "MOBILE_COLLECTOR"
    CLOUD_DB = "CLOUD_DB"
    PENDIENTE_CLASIFICACION_MANUAL = "PENDIENTE_CLASIFICACION_MANUAL"


class UrgencyLevel(str, Enum):
    CRITICAL_STOP = "CRITICAL_STOP"
    DEGRADED_OPERATION = "DEGRADED_OPERATION"
    MINOR_QUERY = "MINOR_QUERY"


class ClientTier(str, Enum):
    ORO_24x7 = "ORO_24x7"
    PLATA_COMERCIAL = "PLATA_COMERCIAL"
    BRONCE = "BRONCE"


class TicketIngestRequest(BaseModel):
    """Payload de entrada validado en borde para ingesta de tickets."""

    model_config = ConfigDict(extra="forbid")

    client_id: str = Field(..., min_length=3, max_length=64, description="Identificador del cliente/tenant SGN LA")
    channel: str = Field(default="PORTAL_WEB", min_length=2, max_length=40)
    reporter_name: str = Field(..., min_length=2, max_length=100)
    raw_subject: str = Field(..., min_length=5, max_length=200)
    raw_body: str = Field(..., min_length=10, max_length=4000)


class ExtractedEntities(BaseModel):
    """Entidades técnicas extraídas del relato no estructurado."""

    model_config = ConfigDict(extra="forbid")

    terminal_id: Optional[str] = Field(default=None, description="Hostname o ID de terminal POS/servidor")
    error_code: Optional[str] = Field(default=None, description="Código de error técnico o fiscal")
    sucursal: Optional[str] = Field(default=None, description="Sucursal o punto de venta afectado")
    hardware_model: Optional[str] = Field(default=None, description="Modelo de impresora fiscal, servidor o módulo")


class AIInferenceResult(BaseModel):
    """Contrato estricto de salida exigido al modelo de lenguaje (Structured Outputs)."""

    model_config = ConfigDict(extra="forbid")

    category: TicketCategory
    inferred_urgency: UrgencyLevel
    confidence_score: float = Field(..., ge=0.0, le=1.0)
    extracted_entities: ExtractedEntities
    structured_summary: list[str] = Field(
        ...,
        min_length=3,
        max_length=3,
        description="Resumen ejecutivo de exactamente 3 líneas: síntoma, componente e impacto.",
    )


class SimilarTicketMatch(BaseModel):
    """Incidente histórico similar recuperado por similitud de coseno."""

    ticket_ref: str
    category: str
    similarity_score: float
    resolution_hint: str


class TicketResponse(BaseModel):
    """Respuesta completa consolidada (Inferencia IA + Motor Determinístico)."""

    id: str
    tenant_id: str
    client_name: str
    client_tier: ClientTier
    channel: str
    reporter_name: str
    raw_subject: str
    sanitized_preview: str
    status: str
    category: TicketCategory
    urgency: UrgencyLevel
    confidence_score: float
    entities: ExtractedEntities
    structured_summary: list[str]
    assigned_queue: str
    final_priority: str
    sla_policy: str
    sla_deadline_utc: str
    fallback_applied: bool
    fallback_reason: Optional[str] = None
    pii_redacted_count: int
    prompt_injection_detected: bool
    llm_model_used: str
    llm_latency_ms: int
    prompt_tokens: int
    completion_tokens: int
    estimated_cost_usd: float
    similar_tickets: list[SimilarTicketMatch] = []
    created_at_utc: str


class ManualTriageUpdate(BaseModel):
    """Reclasificación rápida en 1 clic desde Consola de Guardias N1/N2/N3."""

    model_config = ConfigDict(extra="forbid")

    category: TicketCategory
    urgency: Optional[UrgencyLevel] = None


class SimulateFaultRequest(BaseModel):
    """Control para simular caída/Rate Limit HTTP 429 del proveedor IA."""

    model_config = ConfigDict(extra="forbid")

    simulate_outage: bool
    reason: str = Field(default="Simulación manual de HTTP 429 Rate Limit", max_length=200)
