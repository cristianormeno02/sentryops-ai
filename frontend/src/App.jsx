import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  ExternalLink,
  FileText,
  Inbox,
  Loader2,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Zap,
} from 'lucide-react';
import {
  API_BASE,
  fetchHealth,
  fetchMetricsAndLogs,
  fetchMocks,
  fetchTickets,
  ingestTicket,
  patchManualTriage,
  simulateFault,
} from './api';

const CATEGORY_LABELS = {
  POS_FISCAL: 'POS / Fiscal TPV',
  ERP_CORE: 'ERP Core / Contable',
  ECOMMERCE_SYNC: 'E-Commerce Sync',
  MOBILE_COLLECTOR: 'App Móvil Campo',
  CLOUD_DB: 'Cloud / Base de Datos',
  PENDIENTE_CLASIFICACION_MANUAL: 'Pendiente Triaje Manual',
};

const CATEGORY_COLORS = {
  POS_FISCAL: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  ERP_CORE: 'bg-blue-100 text-blue-800 border-blue-200',
  ECOMMERCE_SYNC: 'bg-cyan-100 text-cyan-800 border-cyan-200',
  MOBILE_COLLECTOR: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  CLOUD_DB: 'bg-purple-100 text-purple-800 border-purple-200',
  PENDIENTE_CLASIFICACION_MANUAL: 'bg-amber-100 text-amber-900 border-amber-300',
};

const URGENCY_COLORS = {
  CRITICAL_STOP: 'bg-rose-100 text-rose-800 border-rose-200',
  DEGRADED_OPERATION: 'bg-orange-100 text-orange-800 border-orange-200',
  MINOR_QUERY: 'bg-slate-100 text-slate-700 border-slate-200',
};

const URGENCY_LABELS = {
  CRITICAL_STOP: 'Crítica (Parada Operativa)',
  DEGRADED_OPERATION: 'Alta (Operación Degradada)',
  MINOR_QUERY: 'Media / Consulta',
};

const PROCESSING_STAGES = [
  '1/3 Sanitizando PII y encapsulando en delimitadores XML (OWASP LLM01)...',
  '2/3 Ejecutando inferencia semántica estructurada en Google Gemini...',
  '3/3 Calculando SLA exacto y matriz determinística de guardias N1/N2/N3...',
];

export default function App() {
  const [activeTab, setActiveTab] = useState('ingest');
  const [health, setHealth] = useState(null);
  const [clients, setClients] = useState([]);
  const [examples, setExamples] = useState([]);

  // Estado del formulario de Ingesta (Heurísticas #1, #3, #5, #9)
  const [clientId, setClientId] = useState('CLI-EST-SUR-042');
  const [channel, setChannel] = useState('POS_AGENT_WEBHOOK');
  const [reporterName, setReporterName] = useState('Carlos Gómez');
  const [rawSubject, setRawSubject] = useState('');
  const [rawBody, setRawBody] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [stageIndex, setStageIndex] = useState(0);
  const [submitError, setSubmitError] = useState('');
  const [lastResult, setLastResult] = useState(null);
  const abortCtrlRef = useRef(null);

  // Consola de Guardias
  const [tickets, setTickets] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [triageBusyId, setTriageBusyId] = useState('');

  // Telemetría de Silicio & OWASP
  const [metricsData, setMetricsData] = useState(null);
  const [simBusy, setSimBusy] = useState(false);

  const loadHeaderAndMocks = async () => {
    try {
      const [h, m] = await Promise.all([fetchHealth(), fetchMocks()]);
      setHealth(h);
      setClients(m.clients || []);
      setExamples(m.examples || []);
    } catch {
      setHealth(null);
    }
  };

  const loadTickets = async (cat = categoryFilter) => {
    setLoadingTickets(true);
    try {
      const list = await fetchTickets(cat);
      setTickets(list);
    } catch {
      setTickets([]);
    } finally {
      setLoadingTickets(false);
    }
  };

  const loadMetrics = async () => {
    try {
      const data = await fetchMetricsAndLogs();
      setMetricsData(data);
      setHealth((prev) => (prev ? { ...prev, circuit_breaker: data.circuit_breaker } : prev));
    } catch {
      // Mantiene vista sin romper UI
    }
  };

  useEffect(() => {
    loadHeaderAndMocks();
    loadTickets('ALL');
    loadMetrics();
  }, []);

  useEffect(() => {
    if (!isSubmitting) return undefined;
    const timer = setInterval(() => {
      setStageIndex((prev) => (prev + 1) % PROCESSING_STAGES.length);
    }, 900);
    return () => clearInterval(timer);
  }, [isSubmitting]);

  // Validación previa en frontend (Heurística #5: Prevención de errores)
  const subjectValid = rawSubject.trim().length >= 5;
  const bodyValid = rawBody.trim().length >= 10;
  const reporterValid = reporterName.trim().length >= 2;
  const canSubmit = subjectValid && bodyValid && reporterValid && !isSubmitting;

  const handleLoadExample = (ex) => {
    setClientId(ex.client_id);
    setChannel(ex.channel);
    setReporterName(ex.reporter_name);
    setRawSubject(ex.raw_subject);
    setRawBody(ex.raw_body);
    setSubmitError('');
    setLastResult(null);
  };

  const handleResetForm = () => {
    if (isSubmitting && abortCtrlRef.current) {
      abortCtrlRef.current.abort();
      setIsSubmitting(false);
      setSubmitError('Solicitud cancelada por el usuario antes de completar el envío.');
      return;
    }
    setRawSubject('');
    setRawBody('');
    setSubmitError('');
    setLastResult(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;

    setSubmitError('');
    setIsSubmitting(true);
    setStageIndex(0);
    const ctrl = new AbortController();
    abortCtrlRef.current = ctrl;

    try {
      const res = await ingestTicket(
        {
          client_id: clientId,
          channel,
          reporter_name: reporterName.trim(),
          raw_subject: rawSubject.trim(),
          raw_body: rawBody.trim(),
        },
        ctrl.signal
      );
      setLastResult(res);
      await Promise.all([loadTickets(categoryFilter), loadMetrics(), loadHeaderAndMocks()]);
    } catch (err) {
      if (err.name === 'AbortError') {
        setSubmitError('Envío cancelado por el operador.');
      } else {
        setSubmitError(
          err.message || 'No pudimos conectar con el servicio de triaje. Verificá que el backend esté activo.'
        );
      }
    } finally {
      setIsSubmitting(false);
      abortCtrlRef.current = null;
    }
  };

  const handleQuickTriage = async (ticketId, newCategory) => {
    setTriageBusyId(ticketId);
    try {
      await patchManualTriage(ticketId, newCategory);
      await Promise.all([loadTickets(categoryFilter), loadMetrics()]);
    } finally {
      setTriageBusyId('');
    }
  };

  const handleToggleSimulation = async () => {
    const currentlyOpen = metricsData?.circuit_breaker?.simulated_outage;
    setSimBusy(true);
    try {
      await simulateFault(!currentlyOpen, 'Simulación manual HTTP 429 Rate Limit desde Panel de Auditoría');
      await Promise.all([loadMetrics(), loadHeaderAndMocks()]);
    } finally {
      setSimBusy(false);
    }
  };

  const cbState = health?.circuit_breaker?.state || 'UNKNOWN';
  const cbIsOpen = cbState === 'OPEN';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Header Institucional y Estado del Sistema (Heurística #1) */}
      <header className="bg-navy-900 text-white shadow-md border-b border-navy-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-teal-500/20 border border-teal-400/40 flex items-center justify-center">
              <ShieldCheck className="w-6 h-6 text-teal-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight">SentryOps AI</h1>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-teal-500/20 text-teal-200 border border-teal-400/30">
                  SGN LA · Triaje Híbrido
                </span>
              </div>
              <p className="text-xs text-slate-300">
                Inferencia Semántica (Google Gemini) + Motor Determinístico de SLA y Guardias N1/N2/N3
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium border ${
                health?.status === 'ok'
                  ? 'bg-emerald-500/15 text-emerald-200 border-emerald-400/30'
                  : 'bg-rose-500/20 text-rose-200 border-rose-400/40'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${health?.status === 'ok' ? 'bg-emerald-400' : 'bg-rose-400'}`} />
              {health?.status === 'ok' ? 'Backend Online' : 'Backend Desconectado'}
            </span>

            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium border ${
                cbIsOpen
                  ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                  : 'bg-sky-500/15 text-sky-200 border-sky-400/30'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              Circuit Breaker: {cbState}
            </span>

            <a
              href={`${API_BASE}/docs`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-slate-100 border border-white/15 transition"
            >
              Swagger API
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {/* Navegación entre las 3 Vistas Principales */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex gap-1 border-t border-white/10 pt-2">
          <button
            type="button"
            onClick={() => setActiveTab('ingest')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-t-lg transition ${
              activeTab === 'ingest'
                ? 'bg-slate-50 text-navy-900'
                : 'text-slate-300 hover:text-white hover:bg-white/10'
            }`}
          >
            <Send className="w-4 h-4" />
            1. Portal de Ingesta (Cliente SGN LA)
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('console');
              loadTickets(categoryFilter);
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-t-lg transition ${
              activeTab === 'console'
                ? 'bg-slate-50 text-navy-900'
                : 'text-slate-300 hover:text-white hover:bg-white/10'
            }`}
          >
            <Inbox className="w-4 h-4" />
            2. Consola de Guardias N1/N2/N3
            <span className="ml-1 px-1.5 py-0.5 text-[11px] rounded-full bg-navy-800 text-white">
              {tickets.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('telemetry');
              loadMetrics();
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-t-lg transition ${
              activeTab === 'telemetry'
                ? 'bg-slate-50 text-navy-900'
                : 'text-slate-300 hover:text-white hover:bg-white/10'
            }`}
          >
            <Terminal className="w-4 h-4" />
            3. Auditoría de Silicio, Logs & OWASP
          </button>
        </div>
      </header>

      {/* Aviso claro si el Circuit Breaker está en Contingencia (Heurística #9) */}
      {cbIsOpen && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs sm:text-sm">
          <div className="max-w-7xl mx-auto flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>Modo Contingencia Activo (Circuit Breaker OPEN):</strong> La API externa de IA está temporalmente
              aislada por protección. Todos los tickets nuevos se enrutan sin bloqueo a{' '}
              <code>PENDIENTE_CLASIFICACION_MANUAL</code> conservando el cálculo exacto de SLA.
            </span>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {/* =================================================================
            VISTA 1: PORTAL DE INGESTA DE TICKETS
           ================================================================= */}
        {activeTab === 'ingest' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Columna Izquierda: Formulario */}
            <div className="lg:col-span-7 bg-white rounded-xl shadow-sm border border-slate-200 p-5 sm:p-6">
              <div className="flex items-start justify-between gap-4 mb-4">
                <div>
                  <h2 className="text-base font-bold text-navy-900">Reportar Incidente Operativo</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Ingesta con sanitización PII previa, delimitadores XML y enrutamiento determinístico de SLA.
                  </p>
                </div>
              </div>

              {/* Botones de Escenarios Sintéticos */}
              <div className="mb-5">
                <p className="text-xs font-semibold text-slate-600 mb-2">
                  Cargar escenario sintético de prueba (SGN LA):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {examples.map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => handleLoadExample(ex)}
                      className="text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-navy-900 hover:text-white hover:border-navy-900 transition font-medium"
                    >
                      {ex.label}
                    </button>
                  ))}
                </div>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Cliente / Contrato SGN LA
                    </label>
                    <select
                      value={clientId}
                      onChange={(e) => setClientId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-navy-800"
                    >
                      {clients.length > 0 ? (
                        clients.map((c) => (
                          <option key={c.client_id} value={c.client_id}>
                            {c.name} [{c.tier}]
                          </option>
                        ))
                      ) : (
                        <option value="CLI-EST-SUR-042">Estación Sur S.R.L. [ORO_24x7]</option>
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Canal de Origen</label>
                    <select
                      value={channel}
                      onChange={(e) => setChannel(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-navy-800"
                    >
                      <option value="POS_AGENT_WEBHOOK">Terminal POS / TPV (Webhook)</option>
                      <option value="PORTAL_WEB">Portal Web Clientes</option>
                      <option value="EMAIL_INBOUND">Correo Electrónico (Inbound)</option>
                      <option value="MOBILE_APP">App Móvil SGN Data Collector</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Operador que reporta
                  </label>
                  <input
                    type="text"
                    value={reporterName}
                    onChange={(e) => setReporterName(e.target.value)}
                    placeholder="Nombre y rol (ej. Carlos Gómez - Encargado)"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-navy-800"
                  />
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="block text-xs font-semibold text-slate-700">Asunto del Incidente</label>
                    <span className={`text-[11px] ${subjectValid ? 'text-emerald-600' : 'text-slate-400'}`}>
                      {rawSubject.trim().length}/5 mín.
                    </span>
                  </div>
                  <input
                    type="text"
                    value={rawSubject}
                    onChange={(e) => setRawSubject(e.target.value)}
                    placeholder="Ej. Caja 1 bloqueada sin cierre Z ni emisión de Factura A"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-navy-800"
                  />
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Descripción libre del problema / logs
                    </label>
                    <span className={`text-[11px] ${bodyValid ? 'text-emerald-600' : 'text-slate-400'}`}>
                      {rawBody.trim().length}/10 mín. (máx. 4000)
                    </span>
                  </div>
                  <textarea
                    rows={5}
                    value={rawBody}
                    onChange={(e) => setRawBody(e.target.value)}
                    placeholder="Describí en tus palabras qué falla, en qué sucursal o terminal y qué mensaje de error aparece..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-navy-800"
                  />
                </div>

                {/* Indicador de Estado paso a paso (Heurística #1) */}
                {isSubmitting && (
                  <div className="rounded-lg bg-sky-50 border border-sky-200 p-3 flex items-center gap-3 text-xs text-sky-900">
                    <Loader2 className="w-4 h-4 animate-spin text-sky-600 shrink-0" />
                    <span className="font-medium">{PROCESSING_STAGES[stageIndex]}</span>
                  </div>
                )}

                {/* Mensajes de Error Amigables (Heurística #9) */}
                {submitError && (
                  <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 flex items-start gap-2.5 text-xs text-rose-900">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">Atención en el envío</p>
                      <p>{submitError}</p>
                    </div>
                  </div>
                )}

                {/* Botones de Acción + Cancelar/Limpiar (Heurísticas #3 y #5) */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleResetForm}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {isSubmitting ? 'Cancelar envío en curso' : 'Limpiar formulario'}
                  </button>

                  <button
                    type="submit"
                    disabled={!canSubmit}
                    className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold transition ${
                      canSubmit
                        ? 'bg-navy-900 hover:bg-navy-800 text-white shadow-sm'
                        : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    {isSubmitting ? 'Procesando Triaje...' : 'Enviar y Ejecutar Triaje Híbrido'}
                  </button>
                </div>
              </form>
            </div>

            {/* Columna Derecha: Resultado Inmediato Estructurado */}
            <div className="lg:col-span-5 space-y-4">
              {!lastResult ? (
                <div className="bg-white rounded-xl shadow-sm border border-dashed border-slate-300 p-6 text-center h-full flex flex-col items-center justify-center">
                  <Cpu className="w-10 h-10 text-slate-300 mb-3" />
                  <h3 className="text-sm font-bold text-slate-700">Esperando Ticket de Prueba</h3>
                  <p className="text-xs text-slate-500 mt-1 max-w-xs">
                    Seleccioná uno de los escenarios sintéticos de SGN LA o escribí un reclamo libre para ver en vivo la
                    sanitización OWASP, la clasificación de Gemini y el cálculo exacto de SLA.
                  </p>
                </div>
              ) : (
                <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <span className="text-[11px] font-mono text-slate-500">{lastResult.id}</span>
                      <h3 className="text-sm font-bold text-navy-900 mt-0.5">{lastResult.raw_subject}</h3>
                    </div>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${
                        CATEGORY_COLORS[lastResult.category] || 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      {CATEGORY_LABELS[lastResult.category] || lastResult.category}
                    </span>
                  </div>

                  {lastResult.fallback_applied && (
                    <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                      <p className="font-bold flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-amber-600" />
                        Vía de Contingencia Determinística Activada
                      </p>
                      <p className="mt-1 text-amber-800">{lastResult.fallback_reason}</p>
                    </div>
                  )}

                  {/* Resumen Ejecutivo de 3 Líneas */}
                  <div className="bg-slate-50 rounded-lg border border-slate-200 p-3.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                      Resumen Ejecutivo (3 Líneas)
                    </p>
                    <ul className="space-y-1.5 text-xs text-slate-800">
                      {lastResult.structured_summary.map((line, i) => (
                        <li key={i} className="leading-relaxed">
                          {line}
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Badges de Guardrails OWASP */}
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      PII Enmascarado: {lastResult.pii_redacted_count}
                    </span>
                    {lastResult.prompt_injection_detected && (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-50 text-rose-800 border border-rose-200 font-bold">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        OWASP LLM01 Neutralizado
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 text-slate-700 border border-slate-200 font-mono">
                      {lastResult.llm_latency_ms} ms · {lastResult.prompt_tokens + lastResult.completion_tokens} tok
                    </span>
                  </div>

                  {/* Salida Determinística: SLA + Guardia */}
                  <div className="rounded-lg bg-navy-900 text-white p-3.5 text-xs space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-slate-300">Cola Asignada (Determinística):</span>
                      <span className="font-bold text-teal-300">{lastResult.assigned_queue}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-300">Política SLA / Prioridad:</span>
                      <span className="font-semibold">
                        {lastResult.sla_policy} ({lastResult.final_priority})
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-300">Vencimiento Exacto (UTC):</span>
                      <span className="font-mono">{lastResult.sla_deadline_utc}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* =================================================================
            VISTA 2: CONSOLA OPERATIVA DE GUARDIAS N1/N2/N3
           ================================================================= */}
        {activeTab === 'console' && (
          <div className="space-y-4">
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-navy-900">Bandeja Operativa de Guardias N1 / N2 / N3</h2>
                <p className="text-xs text-slate-500">
                  Bloques cognitivos de 3 líneas, entidades extraídas, vencimientos SLA y reclasificación rápida.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    loadTickets(e.target.value);
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium bg-white"
                >
                  <option value="ALL">Todas las categorías</option>
                  {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => loadTickets(categoryFilter)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-100"
                >
                  Actualizar
                </button>
              </div>
            </div>

            {loadingTickets ? (
              <div className="text-center py-12 text-sm text-slate-500">Cargando incidentes...</div>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {tickets.map((t) => (
                  <div
                    key={t.id}
                    className={`bg-white rounded-xl shadow-sm border p-5 ${
                      t.fallback_applied ? 'border-amber-300 ring-1 ring-amber-200' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-navy-900 bg-slate-100 px-2 py-0.5 rounded">
                          {t.id}
                        </span>
                        <span
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                            CATEGORY_COLORS[t.category] || 'bg-slate-100'
                          }`}
                        >
                          {CATEGORY_LABELS[t.category] || t.category}
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                            URGENCY_COLORS[t.urgency] || 'bg-slate-100'
                          }`}
                        >
                          {URGENCY_LABELS[t.urgency] || t.urgency}
                        </span>
                        {t.prompt_injection_detected && (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200">
                            OWASP LLM01 Bloqueado
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                          <Clock className="w-3.5 h-3.5 text-navy-800" />
                          SLA: {t.sla_deadline_utc}
                        </span>
                        <span className="font-mono text-[11px] bg-navy-900 text-white px-2 py-0.5 rounded">
                          {t.assigned_queue}
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-1 lg:grid-cols-12 gap-4">
                      <div className="lg:col-span-8 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-bold text-slate-900">{t.raw_subject}</h3>
                          <span className="text-[11px] text-slate-500">
                            {t.client_name} · Canal: {t.channel}
                          </span>
                        </div>

                        <div className="bg-slate-50 rounded-lg border border-slate-200 p-3 text-xs text-slate-800 space-y-1">
                          {t.structured_summary.map((s, idx) => (
                            <p key={idx}>{s}</p>
                          ))}
                        </div>

                        {/* Smart Badges de Entidades Extraídas */}
                        <div className="flex flex-wrap gap-1.5 text-[11px]">
                          <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700">
                            Terminal/Host: <strong>{t.entities?.terminal_id || 'No especificado'}</strong>
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 font-mono">
                            Error: <strong>{t.entities?.error_code || 'N/D'}</strong>
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700">
                            Sucursal: <strong>{t.entities?.sucursal || 'No especificada'}</strong>
                          </span>
                        </div>
                      </div>

                      {/* Columna derecha: Similares + Acción Rápida 1-Clic */}
                      <div className="lg:col-span-4 flex flex-col justify-between gap-3 bg-slate-50/70 rounded-lg border border-slate-200 p-3">
                        <div>
                          <p className="text-[11px] font-bold uppercase text-slate-500 mb-1.5">
                            Similares Históricos (k-NN)
                          </p>
                          {t.similar_tickets && t.similar_tickets.length > 0 ? (
                            <div className="space-y-1.5">
                              {t.similar_tickets.map((sim) => (
                                <div key={sim.ticket_ref} className="text-[11px] bg-white p-2 rounded border border-slate-200">
                                  <div className="flex justify-between font-semibold text-navy-900">
                                    <span>{sim.ticket_ref}</span>
                                    <span>Similitud: {Math.round(sim.similarity_score * 100)}%</span>
                                  </div>
                                  <p className="text-slate-600 mt-0.5">{sim.resolution_hint}</p>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-[11px] text-slate-400">Sin coincidencias previas registradas.</p>
                          )}
                        </div>

                        {/* Reclasificación 1-Clic si entró por contingencia o baja confianza */}
                        <div className="pt-2 border-t border-slate-200">
                          <p className="text-[11px] font-semibold text-slate-600 mb-1.5">
                            {t.fallback_applied
                              ? '⚡ Contingencia: Asignar módulo en 1 clic'
                              : 'Re-enrutar manualmente (N1):'}
                          </p>
                          <div className="flex flex-wrap gap-1">
                            {['POS_FISCAL', 'ERP_CORE', 'ECOMMERCE_SYNC', 'CLOUD_DB'].map((catKey) => (
                              <button
                                key={catKey}
                                type="button"
                                disabled={triageBusyId === t.id}
                                onClick={() => handleQuickTriage(t.id, catKey)}
                                className="text-[10px] px-2 py-1 rounded bg-white border border-slate-300 hover:bg-navy-900 hover:text-white font-semibold transition"
                              >
                                {CATEGORY_LABELS[catKey]}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* =================================================================
            VISTA 3: AUDITORÍA DE SILICIO, LOGS & OWASP
           ================================================================= */}
        {activeTab === 'telemetry' && (
          <div className="space-y-6">
            {/* Tarjetas de KPIs de Silicio + Simulador de Circuit Breaker */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <p className="text-[11px] font-semibold text-slate-500 uppercase">Tickets Procesados</p>
                <p className="text-2xl font-bold text-navy-900 mt-1">{metricsData?.kpis?.total_tickets ?? 0}</p>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <p className="text-[11px] font-semibold text-slate-500 uppercase">Latencia Promedio</p>
                <p className="text-2xl font-bold text-navy-900 mt-1">{metricsData?.kpis?.avg_latency_ms ?? 0} ms</p>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <p className="text-[11px] font-semibold text-slate-500 uppercase">Tokens Totales</p>
                <p className="text-2xl font-bold text-navy-900 mt-1">{metricsData?.kpis?.total_tokens ?? 0}</p>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <p className="text-[11px] font-semibold text-slate-500 uppercase">Costo Acumulado</p>
                <p className="text-2xl font-bold text-emerald-700 mt-1">
                  ${(metricsData?.kpis?.total_cost_usd ?? 0).toFixed(5)}
                </p>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-4 col-span-2 lg:col-span-1 flex flex-col justify-between">
                <p className="text-[11px] font-semibold text-slate-500 uppercase">Prueba de Resiliencia</p>
                <button
                  type="button"
                  disabled={simBusy}
                  onClick={handleToggleSimulation}
                  className={`mt-2 w-full px-3 py-2 rounded-lg text-xs font-bold transition ${
                    metricsData?.circuit_breaker?.simulated_outage
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'bg-amber-600 hover:bg-amber-700 text-white'
                  }`}
                >
                  {metricsData?.circuit_breaker?.simulated_outage
                    ? 'Restaurar API Gemini (CLOSED)'
                    : 'Simular Caída HTTP 429 (OPEN)'}
                </button>
              </div>
            </div>

            {/* Consola de Terminal Real: Payloads HTTP 200, ms y tokens */}
            <div className="bg-slate-950 text-slate-100 rounded-xl shadow-md border border-slate-800 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-mono font-semibold text-emerald-400">
                  <Activity className="w-4 h-4" />
                  Evidencia Empírica de Silicio — Logs de Servidor en Tiempo Real (HTTP 200, Latencia ms, Tokens)
                </div>
                <button
                  type="button"
                  onClick={loadMetrics}
                  className="text-xs px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                >
                  Refrescar Logs
                </button>
              </div>
              <div className="p-4 font-mono text-xs space-y-2 max-h-80 overflow-y-auto">
                {(metricsData?.api_logs || []).map((log) => (
                  <div key={log.id} className="border-b border-slate-800/80 pb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-slate-500">[{log.created_at_utc}]</span>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">
                        HTTP {log.http_status}
                      </span>
                      <span className="text-sky-300">
                        {log.method} {log.path}
                      </span>
                      <span className="text-amber-300">{log.latency_ms} ms</span>
                      <span className="text-purple-300">{log.tokens_used} tokens</span>
                      <span className="text-slate-400">({log.model_name})</span>
                    </div>
                    <div className="text-slate-300 mt-1 break-all pl-2 border-l-2 border-slate-700">
                      {log.payload_preview}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Log de Ciberseguridad OWASP */}
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="px-5 py-3.5 bg-navy-900 text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-teal-300" />
                <h3 className="text-sm font-bold">Log de Auditoría de Ciberseguridad OWASP (LLM01, API4, PII)</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-600 uppercase text-[11px]">
                    <tr>
                      <th className="px-4 py-2.5">Fecha UTC</th>
                      <th className="px-4 py-2.5">Estándar</th>
                      <th className="px-4 py-2.5">Evento</th>
                      <th className="px-4 py-2.5">Detalle Auditado</th>
                      <th className="px-4 py-2.5">Contramedida Ejecutada</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {(metricsData?.security_events || []).map((ev) => (
                      <tr key={ev.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap">{ev.created_at_utc}</td>
                        <td className="px-4 py-2.5 font-bold text-navy-900 whitespace-nowrap">{ev.risk_code}</td>
                        <td className="px-4 py-2.5 font-mono text-rose-700">{ev.event_type}</td>
                        <td className="px-4 py-2.5 text-slate-700">{ev.detail}</td>
                        <td className="px-4 py-2.5 text-emerald-700 font-medium">{ev.action_taken}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
