# RF-43 — Protocolo SOS "Tengo ganas de vapear"

## Estado

RF-43 v2.0 (`fix/chat-sos-rf43-v2`).

## Operación y acceso

Estudiante (`@AccesoEstudiante()`). CSRF en las escrituras. Envoltura `{ data }`. `Cache-Control: no-store`.

- `POST /chat/sos/activar`: body opcional `{ contexto_origen?: { modulo, ruta, estado? } }`. `modulo` ∈ `CHAT`, `DIARIO`, `CRONOGRAMA`, `CONTENIDO`, `PERFIL`, `OTRO`. Si `estado` supera 16 KB se descarta sin bloquear el SOS.
- Las respuestas van por `POST /chat/sesiones/{id_sesion_sos}/respuestas` (RF-30).
- `POST /chat/sos/{id_intervencion}/finalizar`: body `{ motivo: COMPLETADA | CERRADA_POR_USUARIO | TIEMPO_AGOTADO }`.
- Para retomar, `POST /chat/sesiones/iniciar` (RF-32) reanuda la sesión pausada en el mismo nodo.
- Admin: `POST /chat/admin/flujos-sos` `{ nombre }` crea el borrador SOS (siguiente versión) con su nodo inicial: tipo `MENSAJE`, orden 1, «Del 0 al 10, ¿qué tan fuerte es tu deseo de vapear ahora?», `ESCALA` 0–10 con `obligatorio: false` y variable `NIVEL_CRAVING`; flujo y nodo se guardan en una sola transacción. Si falta el tipo `MENSAJE` (404 «El tipo de nodo indicado no existe.») o la variable no es válida (422), no se crea nada. Nodos, transiciones, publicar, clonar y archivar usan las rutas de HU-03 / HU-05. `POST /chat/admin/flujos` rechaza `modalidad=SOS` (400 `MODALIDAD_SOS_RUTA_PROPIA`).

## Respuestas

```json
{
  "activar": {
    "data": {
      "id_intervencion": "uuid",
      "id_sesion_sos": "uuid",
      "sesion_pausada": { "id_sesion": "uuid" },
      "inicio_servidor": "2026-11-20T04:40:00-05:00",
      "fin_maximo_servidor": "2026-11-20T04:41:00-05:00",
      "nodo_actual": {
        "id_nodo": "uuid",
        "bloques": [
          {
            "orden": 1,
            "tipo": "TEXTO",
            "texto": "Del 0 al 10, ¿qué tan fuerte es tu deseo de vapear ahora?"
          }
        ],
        "entrada": {
          "tipo": "ESCALA",
          "min": 0,
          "max": 10,
          "paso": 1,
          "obligatorio": false
        }
      },
      "recursos_apoyo": [{ "nombre": "Línea 106", "telefono": "106" }],
      "contexto_origen": null
    }
  },
  "finalizar": {
    "data": {
      "duracion_segundos": 15,
      "estado": "INCOMPLETA",
      "sesion_pausada": { "id_sesion": "uuid", "id_nodo_actual": "uuid" },
      "contexto_retorno": null
    }
  }
}
```

- activar: 201 · 401 · 403 `CSRF_INVALIDO` · 404 `SIN_FLUJO_SOS` · 409 `INTERVENCION_EN_CURSO` (`detalles.id_intervencion`, `detalles.fin_maximo_servidor`).
- finalizar: 200 · 404 `INTERVENCION_NO_ENCONTRADA` · 409 `INTERVENCION_FINALIZADA` · 400 si el motivo es inválido.
- respuestas en una sesión SOS: 409 `TIEMPO_AGOTADO` después de `fin_maximo_servidor`; 409 `INTERVENCION_FINALIZADA` si ya se cerró.

## Reglas

- El flujo SOS real lo crea y publica psicología desde el panel. El seed de las migraciones es solo respaldo, con contenido provisional, y solo actúa si al correr la migración ya existían un usuario `ADMINISTRATIVO` activo y el tipo de nodo `MENSAJE`; si no, el ambiente queda sin flujo SOS hasta que se cree y publique desde el panel (y este `POST` responde 404 mientras falte el tipo).
- El flujo SOS (`modalidad = SOS`) tiene una sola versión publicada. Para publicarlo se exige una escala inicial opcional de 0 a 10 con la variable `NIVEL_CRAVING` y una transición que acepte omitirla. La validación comprueba también la ausencia de capturas de perfil clínico y enlaces al cronograma.
- Publicar una versión SOS nueva archiva la anterior en la misma operación: nunca hay un momento sin flujo publicado.
- Activar pausa la sesión de terapia ACTIVA (`motivo_pausa = SOS_CRAVING`, `fecha_pausa`) y crea una sesión SOS. Las sesiones SOS no cuentan como pendientes para RF-24 / RF-32.
- El inicio, el límite (+60 s) y la duración salen del reloj de PostgreSQL (`chat.intervenciones_sos`).
- `COMPLETADA` devuelve `COMPLETA` si la sesión SOS alcanzó el nodo final. Cuando quedó a medias, el estudiante la cerró, venció el tiempo o intervino el cron, devuelve `INCOMPLETA`. La duración se mide en el servidor y se topa en 60 s.
- El cierre (`chat.fn_cerrar_intervencion_sos`) escribe `CHAT_SOS_ACTIVADO` en el outbox de RF-39 en la misma transacción. El cron cierra las intervenciones abandonadas tras 30 s de gracia y purga `contexto_origen` 24 h después del cierre (Ley 1581).
- `tipo_craving` sale del perfil vigente (RF-39B); va `null` si no está clasificado.

## Evento a M05

Tópico `chat.sos-activado` en la cola BullMQ de RF-39. `EventoSosActivado` v2.0 incluye `id_evento`, `tipo`, `version`, `id_usuario`, `id_intervencion`, `id_sesion`, `timestamp_activacion` (ISO 8601 UTC), `tipo_craving`, `duracion_intervencion`, `estado_intervencion`, `nivel_deseo_reportado` y `estado_sesion_anterior`.

Al cerrar, Chat toma la última respuesta válida etiquetada como `NIVEL_CRAVING` de esa sesión SOS. `nivel_deseo_reportado` es un entero de 0 a 10 o `null`. RF-63 registra el episodio y normaliza el valor real cuando está presente. Si se omitió la respuesta, el episodio conserva el nivel en `null`.

## Cambio 2026-12-16 (RF-43 v2.0)

- La pregunta de deseo se muestra al activar el SOS y usa los 60 s de la intervención. `POST /chat/sesiones/{id_sesion_sos}/respuestas` acepta `tipo_entrada: ESCALA` y `valor: null` para «Prefiero no responder». La omisión avanza al siguiente nodo y deja la sesión sin una etiqueta de deseo para esa respuesta.
- El estudiante puede retomar la terapia con `POST /chat/sesiones/iniciar`. «Ahora no» vuelve a `contexto_retorno.ruta` y la terapia sigue `PAUSADA`.
- `POST /chat/admin/flujos/{id_flujo}/publicar` requiere rol `ADMINISTRATIVO` o `COORDINADOR_PSI` y CSRF. Devuelve 422 `FLUJO_SOS_INVALIDO` con `detalles.nodos_con_captura_perfil`, `detalles.nodos_con_contenido_cronograma` y `detalles.nodo_inicial_invalido` para identificar las restricciones incumplidas.
- Las migraciones `20261216030000_chat_cierre_sos_rf43_v2` y `20261216030100_chat_flujo_sos_rf43_v2` sustituyen el nivel legado por `nivel_deseo_reportado` (`NULL` en intervenciones históricas), convierten `EXPIRADA` a `INCOMPLETA` y publican el flujo v2. El seed exige un autor administrativo activo y el tipo `MENSAJE`. Psicología tiene pendiente validar el contenido TCC provisional.
- RF-63 dejó de aplicar `NIVEL_CRAVING_SOS` a los episodios. La clave sigue en el catálogo administrativo de RF-79 para conservar su contrato.

## Fuera de alcance

Interfaz del estudiante, FA-2 offline (RF-35), FA-3 crisis severa, bloqueo de push (M07), panel de recursos (solo seed) y micro-evaluación.

## Trazabilidad

- RF-43 (con RF-25, RF-31, RF-32, RF-39). Módulos M-3 → M-5.
- Migraciones: `20261122150000_chat_sos_enums_rf43`, `20261122150100_chat_intervenciones_sos_rf43`. El seed del flujo v1 (contenido provisional) solo corre si existen un usuario ADMINISTRATIVO y el tipo de nodo `MENSAJE`.
- Cambio 2026-11-22: el primer despliegue falló porque Supabase tenía `ck_flujo_combinacion_coherente` (flujos) y `ck_sesion_perfil_coherente` (sesiones), que ninguna migración creaba y que solo admitían GRUPAL y PERSONALIZADA. La migración 2/2 ahora las reemplaza admitiendo SOS.
- Las tablas nuevas se usan con SQL parametrizado hasta que `prisma-generate-schema` regenere `schema.prisma` tras el merge. Hasta regenerar el cliente, Prisma no puede leer filas con `modalidad = SOS`.
- Pruebas: unitarias (`activar-sos`, `finalizar-intervencion-sos`, `crear-flujo-sos`, rama SOS de `publicar-flujo`, `pausar()`, ruteo del worker, 409 SOS en `respuestas`) y e2e `test/chat/sos-craving-rf43.e2e-spec.ts` con `RF43_TEST_DATABASE_URL` (base local `brisa_rf43_*`, migrada y con el cliente Prisma regenerado desde ella).
