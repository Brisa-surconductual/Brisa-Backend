# RF-138 y RF-139 — Banco de mensajes y contenido narrativo

M-8 recibe solicitudes REST con la sesión administrativa completa y aplica la protección CSRF a las escrituras. Las rutas usan los roles administrativos que el módulo reconoce, `ADMINISTRATIVO` y `COORDINADOR_PSI`. El identificador del actor de cada cambio procede de la sesión.

## RF-138

| Método | Ruta bajo `/admin/notificaciones` | Respuesta |
| --- | --- | --- |
| GET | `/mensajes` | `200` con `items`, `total`, `offset`, `limit` |
| POST | `/mensajes` | `201` con `id_mensaje` y estado `INACTIVO` |
| PATCH | `/mensajes/:id_mensaje` | `200` con identificador y estado |
| POST | `/mensajes/:id_mensaje/activar` | `200` con estado `ACTIVO`; `400 TERMINOS_RESTRINGIDOS` con `terminos_detectados` o `400 MENSAJE_ACTIVO_SIN_MOMENTO` |
| POST | `/mensajes/:id_mensaje/inactivar` | `200` con estado `INACTIVO` |
| GET, PUT | `/terminos-restringidos` | `200` con términos, fecha de actualización y `aplica_retroactivamente: false` |

El banco vive en M-7 (RF-84, RF-85 y RF-86); `M07MensajesNotificacionAdapter` le delega cada operación y M-8 no guarda datos de mensajes.

- Tipos: `RECORDATORIO_USO`, `PREVENCION_RECAIDA`, `MOTIVACIONAL`, `ACOMPANAMIENTO_EMOCIONAL`, `RACHA_EN_PAUSA`, `CELEBRACION_LOGRO`.
- Estados: `ACTIVO` e `INACTIVO`. Un mensaje nace `INACTIVO` y no se elimina.
- `momentos_entrega` (opcional al crear y editar): `MANANA`, `TARDE`, `NOCHE`, `FIN_DE_SEMANA`. Para activar se necesita al menos uno.
- `contenido_mensaje`: máximo 160 caracteres visibles, sin `{` ni `}`.
- El listado acepta `tipo_mensaje` y `estado`, con `offset=0` y `limit=20` por defecto y máximo 100. Cada mensaje trae `momentos_entrega`.
- Los términos se comparan por palabra o frase completa, sin distinguir mayúsculas ni tildes (la ñ se conserva).
- El PUT de términos no es retroactivo y devuelve además `mensajes_activos_afectados` (`id_mensaje`, `contenido_mensaje`, `terminos_detectados`, `tipo_mensaje`, `momentos_entrega`).
- Errores propios: `400 MENSAJE_INCOMPLETO`, `CONTENIDO_NO_PERMITIDO`, `MOMENTO_INVALIDO`, `LISTA_TERMINOS_INVALIDA`; `404 MENSAJE_NO_ENCONTRADO`, `LISTA_TERMINOS_NO_CONFIGURADA`; `500 ERROR_GUARDAR_MENSAJE`, `ERROR_GUARDAR_TERMINOS`.

## RF-139

| Método | Ruta bajo `/admin/narrativa` | Respuesta |
| --- | --- | --- |
| GET | `/capitulos`, `/logros` | `200` con `items` |
| POST | `/capitulos`, `/logros` | `201` con el identificador y estado `BORRADOR` |
| PATCH | `/capitulos/:id_capitulo`, `/logros/:id_logro` | `200` con identificador y estado |
| POST | `/capitulos/:id_capitulo/publicar`, `/capitulos/:id_capitulo/inactivar` | `200` con identificador y estado |
| POST | `/logros/:id_logro/activar`, `/logros/:id_logro/inactivar` | `200` con identificador y estado |
| PUT | `/reglas-nivel/:nivel_gamificacion` | `200` con nivel, requisitos y estado |
| GET | `/cobertura` | `200` con totales y capítulos pendientes |

`ContenidoNarrativoPort` conecta RF-105, RF-114 y RF-115. M-6 protege los capítulos completados y valida unidad temporal, referencias y recursos visuales. M-8 conserva el `409 CAPITULO_EN_USO` y los `422 CAPITULO_SIN_UNIDAD_TEMPORAL`, `REFERENCIA_NARRATIVA_INVALIDA` y `RECURSO_VISUAL_INVALIDO`. La cobertura es una consulta informativa. El panel puede actualizarla con el GET después de una escritura. El bloqueo por cobertura corresponde a RF-151.

## Auditoría y dependencias

Cada cambio confirmado registra `GESTION_MENSAJES_NOTIFICACION` o `GESTION_CONTENIDO_NARRATIVO` en RF-123. `detalle.accion_solicitada` conserva la acción REST. Incluye la justificación cuando se envía. La cola existente reintenta la persistencia. Si el envío inicial a Redis falla, el backend conserva el resultado del cambio y reintenta en segundo plano con el mismo UUID, con respaldo idempotente en PostgreSQL. Los reintentos de ese envío inicial duran mientras el proceso sigue activo. El alta conserva el `201` acordado por el contrato REST durante el reintento. La advertencia queda en los logs.

Mientras no exista el proveedor de M-6, las rutas de RF-139 devuelven `503 MODULO_NARRATIVO_NO_DISPONIBLE`. Los casos de prueba sustituyen estos proveedores para verificar ambos contratos.

El contrato REST recibido define la escritura de reglas de nivel y omite la consulta del catálogo que pide RF-139. Su ruta y respuesta quedan por definir. El ejemplo REST envía un UUID como `id_referencia` incluso para `FASE_ALCANZADA`, mientras RF-105 identifica la fase por enum. El contrato HTTP conserva el UUID del ejemplo y el mapeo debe acordarse al conectar M-6. También queda por definir el permiso específico de gestión de cada catálogo si RF-04 requiere distinguirlo de los roles administrativos vigentes.
