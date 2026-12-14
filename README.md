# SentryOps AI — Plataforma Híbrida de Triaje y Ruteo de Incidentes Críticos (SGN LA)

**Curso de Inteligencia Artificial para Programadores · UTN FRBA (Nivel 2 — Entrega Final)**

SentryOps AI es una aplicación web full-stack diseñada bajo arquitectura híbrida para automatizar el triaje de tickets de soporte crítico en el ecosistema de productos de **SGN LA** (Sistemas ERP, Puntos de Venta TPV/POS fiscales, conectores E-commerce y aplicaciones móviles). Por política de confidencialidad comercial, el repositorio opera íntegramente sobre **datos sintéticos (mocks sanitizados)**.

---

## Arquitectura del Sistema

1. **Frontera Estricta IA vs. Lógica Determinística:**
   - **Inferencia Estadística (Google Gemini Flash con *Structured Outputs* Pydantic v2):** Clasificación taxonómica (`POS_FISCAL`, `ERP_CORE`, `ECOMMERCE_SYNC`, `MOBILE_COLLECTOR`, `CLOUD_DB`), estimación de severidad, extracción de entidades técnicas (`terminal_id`, `error_code`, `sucursal`, `hardware_model`) y síntesis ejecutiva de **3 líneas**.
   - **Backend Determinístico (FastAPI + SQLAlchemy):** Sanitización Regex de PII/PCI pre-IA, encapsulado XML `<untrusted_ticket_data>`, cálculo matemático exacto de fechas límite SLA (`ORO_24x7`, `PLATA_COMERCIAL`, `BRONCE`), matriz booleana de enrutamiento a guardias `N1/N2/N3`, similitud histórica `k-NN` y **Circuit Breaker** (`CLOSED` / `OPEN` / `HALF_OPEN`) con degradación elegante a `PENDIENTE_CLASIFICACION_MANUAL`.
2. **Seguridad por Diseño (OWASP):**
   - `OWASP LLM01`: Delimitadores XML + detección de intentos de Prompt Injection + salida cerrada `extra="forbid"`.
   - `OWASP API3`: Gestión de secretos con `pydantic-settings` (`SecretStr`) y `.env` excluido en `.gitignore`.
   - `Privacidad / PII`: Redacción automática de tarjetas (`[REDACTED_CARD]`), CUIT (`[REDACTED_TAX_ID]`) y credenciales (`[REDACTED_SECRET]`) antes de llamar a Gemini.
   - `OWASP API4`: *Rate Limiter* Token Bucket por tenant/IP y tope de presupuesto diario (`DAILY_BUDGET_USD`).

---

## Estructura del Repositorio

```text
SentryOps/
├── backend/
│   ├── app/
│   │   ├── ai_engine.py        # Cliente Google Gemini + Structured Outputs + Fallback
│   │   ├── circuit_breaker.py  # Patrón Circuit Breaker + Simulación HTTP 429
│   │   ├── config.py           # Settings tipados con SecretStr
│   │   ├── database.py         # Conexión SQLAlchemy (SQLite / PostgreSQL)
│   │   ├── deterministic.py    # Cálculo SLA, matriz N1/N2/N3 y k-NN histórico
│   │   ├── main.py             # API FastAPI y endpoints REST + Swagger /docs
│   │   ├── models.py           # Tablas tickets, security_events y api_logs
│   │   ├── schemas.py          # Contratos Pydantic v2
│   │   └── security.py         # Sanitizador PII, guardrails XML y Token Bucket
│   ├── tests/
│   │   └── test_sentryops.py   # Suite pytest
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── App.jsx             # Portal Ingesta, Consola Guardias y Auditoría Silicio
│   │   ├── api.js              # Cliente HTTP hacia FastAPI
│   │   └── index.css           # Estilos Tailwind CSS
│   ├── vercel.json             # Enrutamiento SPA para Vercel
│   └── package.json
├── skills/                     # Skills de Co-Work (Arquitectura, Seguridad OWASP, IA Local)
├── .env.example
├── render.yaml                 # Blueprint de despliegue Backend para Render
└── README.md
```

---

## Ejecución Local

### 1. Backend (FastAPI)
```bash
cd backend
python -m venv venv
# Windows PowerShell:
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy ..\.env.example .env
# Completar GEMINI_API_KEY en .env (opcional; sin clave opera en modo contingencia determinística)
uvicorn app.main:app --reload --port 8000
```
* Swagger UI interactivo disponible en: `http://localhost:8000/docs`
* Pruebas automatizadas: `pytest -v`

### 2. Frontend (React + Vite)
```bash
cd frontend
npm install
copy .env.example .env
npm run dev
```
* Interfaz web disponible en: `http://localhost:5173`

---

## Variables de Entorno

| Variable | Descripción | Valor por defecto |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | API Key de Google AI Studio (requerida en producción para inferencia real) | *(vacío)* |
| `GEMINI_MODEL` | Modelo de Google Gemini utilizado | `gemini-2.5-flash` |
| `DATABASE_URL` | Cadena SQLAlchemy (SQLite local o PostgreSQL en nube) | `sqlite:///./sentryops.db` |
| `ALLOWED_ORIGINS` | Orígenes CORS permitidos separados por coma | `http://localhost:5173` |
| `RATE_LIMIT_PER_MIN` | Límite de peticiones por minuto por tenant/IP (OWASP API4) | `30` |
| `DAILY_BUDGET_USD` | Tope de gasto diario en inferencia LLM (FinOps) | `1.0` |
| `CB_FAILURE_THRESHOLD` | Fallos consecutivos para abrir el Circuit Breaker | `3` |
| `CB_RECOVERY_SECONDS` | Tiempo en segundos antes de sondeo `HALF_OPEN` | `30` |
| `VITE_API_URL` | *(Frontend)* URL pública del backend FastAPI | `http://localhost:8000` |

---

## Guía de Despliegue en Producción (Render + Vercel)

1. **Backend en Render (`https://render.com`):**
   - Conectar este repositorio de GitHub como **Web Service** (o usar *Blueprint* con `render.yaml`).
   - **Root Directory:** `backend`
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - Agregar las variables de entorno `GEMINI_API_KEY` y `ALLOWED_ORIGINS` (con la URL final de Vercel, ej. `https://sentryops-ai.vercel.app`).
2. **Frontend en Vercel (`https://vercel.com`):**
   - Importar el mismo repositorio de GitHub.
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - Agregar la variable de entorno `VITE_API_URL` apuntando a la URL pública de Render (sin barra final, ej. `https://sentryops-ai-backend.onrender.com`).
