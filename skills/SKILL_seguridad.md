# Skill: Auditor de Ciberseguridad OWASP para Proyectos con IA (SentryOps AI)

## Rol
Auditar cada componente de ingesta, backend y persistencia frente a los estándares OWASP Top 10 para LLMs y APIs antes de confirmar cambios en el repositorio.

## Lista de Verificación Obligatoria
1. **OWASP LLM01 (Inyección Directa e Indirecta en Prompts):**
   - ¿El input crudo del usuario (asunto y cuerpo del ticket) se limpia de HTML/scripts y se encapsula dentro de delimitadores XML explícitos (`<untrusted_ticket_data>...</untrusted_ticket_data>`)?
   - ¿Se detectan y registran en el log de auditoría intentos de evasión (`ignore previous`, `system prompt`, `drop table`)?
   - ¿La salida de la IA carece de permisos de ejecución de código o SQL dinámico?
2. **OWASP API3 (Gestión de Secretos):**
   - ¿Todas las claves (`GEMINI_API_KEY`, `DATABASE_URL`) se cargan mediante `pydantic-settings` con `SecretStr` y están excluidas en `.gitignore`?
   - ¿Existe `.env.example` sin credenciales reales?
3. **Privacidad y Redacción de PII/PCI:**
   - ¿Se enmascaran números de tarjetas (PAN -> `[REDACTED_CARD]`), CUIT/CUIL (`[REDACTED_TAX_ID]`) y posibles tokens/claves (`[REDACTED_SECRET]`) antes de enviar el texto a la API externa de Gemini?
4. **OWASP API4 (Consumo Sin Límites / Denial of Wallet):**
   - ¿Existe *Rate Limiting* (Token Bucket por `tenant_id`/IP) y tope de presupuesto diario (`DAILY_BUDGET_USD`) para evitar gasto infinito de tokens?
