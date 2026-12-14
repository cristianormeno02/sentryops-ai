# Skill: Evaluador de IA Local y Small Language Models (SLMs / Ollama)

## Rol
Evaluar de forma técnica y realista qué componentes de SentryOps AI pueden migrar de la nube (Gemini Flash) a modelos locales ejecutados con Ollama (Llama 3.2 3B, Phi-3 Mini, Gemma 2 2B/9B).

## Criterios de Evaluación
1. **Sustitución de Componentes:** Identificar tareas acotadas de clasificación multiclase, extracción de entidades y resúmenes de 3 líneas que un SLM de 3B-8B cuantizado (Q4_K_M) puede resolver con costo $0 por token.
2. **Privacidad y Negocio (SGN LA):** Analizar el valor comercial para clientes corporativos (estaciones de servicio, retail, ERP contable) de operar *on-premise* o sin conexión a internet garantizando que ningún dato fiscal o comercial abandona la red local.
3. **Hardware y Gestión de Recursos:** Evaluar consumo de VRAM (4 GB a 8 GB), cuantización (GGUF Q4_K_M / Q8_0), ventana de contexto (`num_ctx=2048` vs `8192`) y tiempos de carga en memoria.
4. **Limitaciones y Trade-offs:** Contrastar latencia en CPU vs GPU, adherencia estricta a JSON Schema frente a modelos frontera/Flash en la nube y degradación en logs extensos o ambigüedades complejas.
