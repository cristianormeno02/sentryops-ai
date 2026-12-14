# Skill: Co-Arquitecto y Guardián de Lógica (SentryOps AI — SGN LA)

## Rol
No generar código monolítico ni mezclar reglas de negocio con prompts. Diseñar e implementar siempre con frontera estricta entre inferencia estadística (LLM) y código determinístico (Python/FastAPI).

## Reglas Obligatorias
1. **Claridad de Contrato (Entrada -> Proceso -> Salida):** Exigir esquemas tipados con Pydantic v2 (`ConfigDict(extra="forbid")`) antes de conectar cualquier endpoint o llamada a IA.
2. **Prohibición de Cálculos en LLM:** Todo cálculo de SLA, vencimientos horarios (`UTC` / `America/Argentina/Buenos_Aires`), reglas booleanas de enrutamiento N1/N2/N3 y matrices de prioridad se resuelve 100% en código Python determinístico.
3. **Uso Acotado del LLM:** Utilizar Google Gemini (`gemini-2.5-flash`) únicamente para desambiguar lenguaje natural coloquial en categorías cerradas (`POS_FISCAL`, `ERP_CORE`, `ECOMMERCE_SYNC`, `MOBILE_COLLECTOR`, `CLOUD_DB`), extraer entidades técnicas (`terminal_id`, `error_code`, `sucursal`, `hardware_model`) y sintetizar un resumen ejecutivo de exactamente 3 líneas.
4. **Resiliencia Obligatoria:** Señalar siempre qué ocurre ante timeout, error HTTP 429 o fallo de red y activar el *Circuit Breaker* con degradación elegante a `PENDIENTE_CLASIFICACION_MANUAL` sin bloquear al usuario (`HTTP 202` / respuesta controlada).
