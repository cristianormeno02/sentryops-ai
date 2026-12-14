"""Motor determinístico de negocio: clientes SGN LA, SLA exacto, ruteo N1/N2/N3 y k-NN histórico."""

import math
import re
from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Optional

from .schemas import ClientTier, SimilarTicketMatch, TicketCategory, UrgencyLevel

# Catálogo sintético de clientes de SGN LA (mocks sanitizados)
SYNTHETIC_CLIENTS: dict[str, dict[str, str]] = {
    "CLI-EST-SUR-042": {
        "name": "Estación de Servicio Ruta Sur S.R.L. (Sintético)",
        "tier": ClientTier.ORO_24x7.value,
    },
    "CLI-FERR-NORTE-018": {
        "name": "Ferretería Industrial Norte S.A. (Sintético)",
        "tier": ClientTier.PLATA_COMERCIAL.value,
    },
    "CLI-DIST-CUYO-091": {
        "name": "Distribuidora Mayorista Cuyo (Sintético)",
        "tier": ClientTier.BRONCE.value,
    },
}

# Base de conocimiento histórica sintética de SGN LA para similitud semántica (k-NN coseno)
HISTORICAL_KB = [
    {
        "ticket_ref": "TCK-2026-041102",
        "category": TicketCategory.POS_FISCAL.value,
        "keywords": "pos caja controlador fiscal hasar epson cierre z factura a spooler puerto com afip",
        "resolution_hint": "Reiniciar servicio Spooler Fiscal SGN, validar puerto COM asignado y reintentar cierre Z.",
    },
    {
        "ticket_ref": "TCK-2026-078319",
        "category": TicketCategory.POS_FISCAL.value,
        "keywords": "surtidor playa terminal tpv lote tarjeta posnet timeout despacho combustible turno",
        "resolution_hint": "Verificar enlace TCP entre controlador de playa y TPV; re-sincronizar lote pendiente.",
    },
    {
        "ticket_ref": "TCK-2026-052910",
        "category": TicketCategory.ERP_CORE.value,
        "keywords": "erp facturacion electronica afip arca cae wsaa token certificado asiento contable",
        "resolution_hint": "Renovar ticket de acceso WSAA en módulo Fiscal ERP y validar vigencia de certificado digital.",
    },
    {
        "ticket_ref": "TCK-2026-061204",
        "category": TicketCategory.ERP_CORE.value,
        "keywords": "erp stock inventario deposito lista precios remito cuenta corriente saldo cliente",
        "resolution_hint": "Ejecutar recálculo de saldos e integridad de stock en módulo ERP Inventario.",
    },
    {
        "ticket_ref": "TCK-2026-071045",
        "category": TicketCategory.ECOMMERCE_SYNC.value,
        "keywords": "ecommerce woocommerce magento vtex tienda online pedidos stock precios webhook api 504",
        "resolution_hint": "Inspeccionar cola de webhooks del Conector E-Commerce SGN y regenerar token REST de tienda.",
    },
    {
        "ticket_ref": "TCK-2026-068833",
        "category": TicketCategory.MOBILE_COLLECTOR.value,
        "keywords": "app movil data collector android colectora inventario auditoria offline sincronizar",
        "resolution_hint": "Validar conectividad TLS en SGN Data Collector y forzar sincronización de cola SQLite local.",
    },
    {
        "ticket_ref": "TCK-2026-079501",
        "category": TicketCategory.CLOUD_DB.value,
        "keywords": "base de datos sql postgresql deadlock lentitud timeout vpn servidor caido conexion",
        "resolution_hint": "Analizar bloqueos activos en motor SQL (pg_stat_activity) y verificar estado de túnel VPN.",
    },
    {
        "ticket_ref": "TCK-2026-080112",
        "category": TicketCategory.CLOUD_DB.value,
        "keywords": "error 500 servidor nube saas respaldo backup disco lleno memoria cpu",
        "resolution_hint": "Revisar espacio en volumen de logs transaccionales y escalar pool de conexiones.",
    },
]


def resolve_client_profile(client_id: str) -> tuple[str, ClientTier]:
    """Obtiene el nombre y tier contractual determinístico del cliente SGN LA."""
    profile = SYNTHETIC_CLIENTS.get(client_id)
    if profile:
        return profile["name"], ClientTier(profile["tier"])
    return f"Cliente Corporativo {client_id}", ClientTier.PLATA_COMERCIAL


def calculate_sla_deadline(
    created_at_utc: datetime,
    client_tier: ClientTier,
    urgency: UrgencyLevel,
) -> tuple[str, str, str]:
    """
    Calcula determinísticamente la política SLA, prioridad final y fecha límite UTC.
    Prohibido delegar aritmética temporal al LLM.
    """
    sla_minutes_matrix: dict[tuple[ClientTier, UrgencyLevel], tuple[int, str, str]] = {
        (ClientTier.ORO_24x7, UrgencyLevel.CRITICAL_STOP): (15, "ORO_24x7_P1_15MIN", "P1_CRITICAL"),
        (ClientTier.ORO_24x7, UrgencyLevel.DEGRADED_OPERATION): (60, "ORO_24x7_P2_60MIN", "P2_HIGH"),
        (ClientTier.ORO_24x7, UrgencyLevel.MINOR_QUERY): (240, "ORO_24x7_P3_4HS", "P3_MEDIUM"),
        (ClientTier.PLATA_COMERCIAL, UrgencyLevel.CRITICAL_STOP): (30, "PLATA_COM_P1_30MIN", "P1_CRITICAL"),
        (ClientTier.PLATA_COMERCIAL, UrgencyLevel.DEGRADED_OPERATION): (120, "PLATA_COM_P2_2HS", "P2_HIGH"),
        (ClientTier.PLATA_COMERCIAL, UrgencyLevel.MINOR_QUERY): (480, "PLATA_COM_P3_8HS", "P3_MEDIUM"),
        (ClientTier.BRONCE, UrgencyLevel.CRITICAL_STOP): (60, "BRONCE_P1_60MIN", "P1_CRITICAL"),
        (ClientTier.BRONCE, UrgencyLevel.DEGRADED_OPERATION): (240, "BRONCE_P2_4HS", "P2_HIGH"),
        (ClientTier.BRONCE, UrgencyLevel.MINOR_QUERY): (1440, "BRONCE_P4_24HS", "P4_LOW"),
    }

    minutes, policy_name, final_priority = sla_minutes_matrix[(client_tier, urgency)]
    deadline_dt = created_at_utc.astimezone(timezone.utc) + timedelta(minutes=minutes)
    return policy_name, final_priority, deadline_dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def route_ticket_deterministic(
    category: TicketCategory,
    urgency: UrgencyLevel,
    confidence_score: float,
    client_tier: ClientTier,
    error_code: Optional[str],
    fallback_applied: bool,
) -> tuple[str, str]:
    """
    Matriz booleana determinística para asignar cola de guardia (N1 / N2 / N3) y estado.
    """
    if fallback_applied or category == TicketCategory.PENDIENTE_CLASIFICACION_MANUAL:
        if client_tier == ClientTier.ORO_24x7:
            return "COLA_CONTINGENCIA_PRIORITARIA_N1", "CONTINGENCY_MANUAL_TRIAGE"
        return "COLA_TRIAJE_MANUAL_N1", "CONTINGENCY_MANUAL_TRIAGE"

    if confidence_score < 0.75:
        return "MESA_AYUDA_N1_VALIDACION", "NEEDS_N1_REVIEW"

    err_upper = (error_code or "").upper()
    if category == TicketCategory.CLOUD_DB and ("DEADLOCK" in err_upper or "CORRUPT" in err_upper or urgency == UrgencyLevel.CRITICAL_STOP):
        return "GUARDIA_N3_INFRA_DBA", "ROUTED_TO_GUARD"

    queue_map = {
        TicketCategory.POS_FISCAL: "GUARDIA_N2_POS_FISCAL",
        TicketCategory.ERP_CORE: "GUARDIA_N2_ERP_SOLUCIONES",
        TicketCategory.ECOMMERCE_SYNC: "GUARDIA_N2_INTEGRACIONES_WEB",
        TicketCategory.MOBILE_COLLECTOR: "GUARDIA_N2_MOVILIDAD_CAMPO",
        TicketCategory.CLOUD_DB: "GUARDIA_N2_CLOUD_OPS",
    }
    return queue_map.get(category, "MESA_AYUDA_N1_VALIDACION"), "ROUTED_TO_GUARD"


def _tokenize(text: str) -> list[str]:
    return re.findall(r"[a-z0-9áéíóúñ]+", text.lower())


def _cosine_similarity(vec_a: Counter, vec_b: Counter) -> float:
    common = set(vec_a.keys()) & set(vec_b.keys())
    if not common:
        return 0.0
    dot = sum(vec_a[k] * vec_b[k] for k in common)
    norm_a = math.sqrt(sum(v * v for v in vec_a.values()))
    norm_b = math.sqrt(sum(v * v for v in vec_b.values()))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def find_similar_historical_tickets(
    text: str,
    category: TicketCategory,
    top_k: int = 2,
) -> list[SimilarTicketMatch]:
    """Busca incidentes históricos resueltos de SGN LA mediante similitud coseno (simulación pgvector)."""
    query_vec = Counter(_tokenize(text))
    scored: list[SimilarTicketMatch] = []

    for item in HISTORICAL_KB:
        item_vec = Counter(_tokenize(item["keywords"]))
        sim = _cosine_similarity(query_vec, item_vec)
        # Boost determinístico si coincide categoría
        if category != TicketCategory.PENDIENTE_CLASIFICACION_MANUAL and item["category"] == category.value:
            sim = min(0.99, sim + 0.35)
        if sim > 0.12:
            scored.append(
                SimilarTicketMatch(
                    ticket_ref=item["ticket_ref"],
                    category=item["category"],
                    similarity_score=round(sim, 2),
                    resolution_hint=item["resolution_hint"],
                )
            )

    scored.sort(key=lambda x: x.similarity_score, reverse=True)
    return scored[:top_k]
