# RF-24 / RF-26 / RF-29 — Ritmo de la terapia según el cronograma

## Estado

IMPLEMENTADA en `feat/chat-usabilidad-flujo-rf25` (pendiente de PR). Depende de RF-22 (ubicación temporal del usuario), RF-11 (programación de disponibilidad) y RF-17 (cronograma por usuario).

## Operación y acceso

Sin rutas nuevas. Cambian:

- `GET /chat/sesiones/:id_sesion/nodo-actual` y `POST /chat/sesiones/iniciar` (`nodo_actual`): campo nuevo `disponibilidad`.
- `POST /chat/sesiones/:id_sesion/respuestas`: 409 nuevo.

Acceso igual que hoy (cookie de estudiante, `X-CSRF-Token` en el POST).

## Request

Sin cambios.

## Respuestas

| Caso | Respuesta |
| --- | --- |
| Nodo habilitado | `nodo.disponibilidad = { habilitado: true, habilitaAprox: null }` (en `iniciar`: `habilita_aprox`). Contenido y entrada como siempre. |
| Nodo en espera | `nodo.disponibilidad = { habilitado: false, habilitaAprox: "<ISO>" \| null }`, `bloques: []`, `entrada: null`. No se consultan recursos ni se firman URL. |
| Responder un nodo en espera | **409 `NODO_EN_ESPERA_CRONOGRAMA`**, `detalles.habilita_aprox`. No se registra nada. |
| El cronograma no responde | Error del cronograma (500 genérico). Nunca se habilita por defecto. |

## Configuración y validación

1. **Habilitación (R1).** Un nodo sin `id_contenido_cronograma` está habilitado. Con contenido, está habilitado si `fecha_inicio_disponibilidad` del contenido es menor o igual al instante efectivo del usuario en la plantilla. Ese instante es inicio de la plantilla + tiempo efectivo transcurrido (RF-22, descuenta pausas), el mismo cálculo de `fn_contenido_vigente_usuario`. Con el cronograma finalizado, todo está habilitado.
2. **Usuarios atrasados (R2).** Solo se bloquea por inicio, nunca por fin. Un contenido ya iniciado sigue habilitado aunque haya finalizado, así que el usuario puede ponerse al día sin adelantarse a su unidad actual.
3. **Espera (R3).** La sesión avanza hasta el nodo en espera y sigue `ACTIVA`. Al llegar la fecha, el nodo se puede responder sin otra acción.
4. **Fecha (R4).** `habilitaAprox` = ahora + (inicio del contenido − instante efectivo). Es aproximada: una pausa futura la corre.
5. **Sin regla aplicable.** Un contenido que no está programado en el cronograma del usuario (o no tiene fecha de inicio) no bloquea, para que nadie quede trabado de forma permanente.
6. **Límites del módulo.** El chat consulta al cronograma solo por el puerto `ConsultaHabilitacionContenidoPort` (servidor a servidor).

## Trazabilidad

- RF: RF-24, RF-26, RF-29, con RF-22, RF-11 y RF-17 (M-4).
- Módulos: M-3 (Chat), M-4 (Cronograma).
- Migración: `prisma/migrations/20261122010000_chat_cronograma_habilitacion_contenido` (`cronograma.fn_habilitacion_contenido_usuario`).
- Código:
  - Cronograma: `cronograma/application/ports/consulta-habilitacion-contenido.port.ts`, `cronograma/application/service/consulta-habilitacion-contenido.service.ts`, `PrismaContenidoVigenteUsuarioRepository.consultarHabilitacion`.
  - Chat: `chat/application/services/habilitacion-nodo.service.ts`, `chat/domain/policies/habilitacion-nodo.policy.ts`, `chat/infrastructure/persistence/cronograma-habilitacion-contenido-chat.repository.ts`, `presentar-nodo-actual.service.ts`, `procesar-respuesta.use-case.ts`.
- Tests: `habilitacion-nodo.service.spec.ts`, `respuestas-conversacionales.http.spec.ts` (409), `nodo-actual.http.spec.ts`, `iniciar-o-reanudar-sesion.use-case.spec.ts`.
- Fuera de alcance: la precarga sin conexión (RF-34) aún descarga el árbol completo. Debería limitarse a los nodos habilitados.

## Cambios

### 2026-11-22 · Un flujo para varios cronogramas: el nodo se liga al contenido

**Motivo.** Una programación (`id_contenido_cronograma`) pertenece a un solo cronograma. Con varios cronogramas activos, los estudiantes de los demás cronogramas nunca quedaban bloqueados. Los cronogramas reutilizan los mismos contenidos con unidades y fechas propias.

1. **Chat.** El nodo se liga al **contenido**: `nodos.id_contenido` (FK a `cronograma.contenidos`). `id_contenido_cronograma` queda **obsoleto**: se rellenó desde él, ya no se escribe y se eliminará en una migración posterior. La API de nodos usa `id_contenido` en request y response.
2. **Habilitación.** `fn_habilitacion_contenido_usuario(p_id_usuario, p_id_contenido, p_fecha)` busca la programación del contenido **en el cronograma asignado al usuario**. Las reglas R1–R5 no cambian. Si el contenido no está programado en su cronograma, no bloquea.
3. **Recursos del nodo.** Se consultan por `id_contenido`. Esto corrige un bug: antes se pasaba el id de la programación y ningún recurso se encontraba.
4. **M04 (cronograma).** Un contenido se programa **a lo sumo una vez por cronograma**. Antes era una vez en todo el sistema, aunque el mensaje de `ContenidoUnicaUnidadTemporalException` ya decía "dentro del mismo cronograma".
   - Nueva columna `contenidos_cronograma.id_cronograma`, asignada por trigger desde la unidad.
   - El único global `uq_contenido_unico_en_cronograma` se reemplaza por `uq_contenido_unico_por_cronograma (id_cronograma, id_contenido)`.
   - `AsociarContenidoUnidadTemporalUseCase` valida con `obtenerPorIdContenidoEnCronograma`.
   - El catálogo de contenidos de M04 muestra la primera programación. Mostrarlas todas queda para el equipo de M04 (aclaración A-070 del frontend).
5. **Catálogo admin** (`GET /chat/admin/catalogos`). Nueva lista `contenidos` = `[{ id_contenido, nombre_contenido, tipo_contenido, programaciones: [{ id_contenido_cronograma, cronograma: { id_cronograma, nombre_cronograma, estado }, unidad: { id_unidad_temporal, orden_unidad, nombre_unidad, fecha_inicio, fecha_fin }, fecha_inicio_disponibilidad, fecha_fin_disponibilidad }] }]`. Las fechas de la unidad son de plantilla, en formato `AAAA-MM-DD`. `contenidos_cronograma` se mantiene mientras haya clientes que lo usen.

Migración: `prisma/migrations/20261122030000_cronograma_contenido_por_cronograma_y_nodo_contenido`.

### 2026-12-08 · Conversación del chat por unidad temporal

**HU** «Conversación del chat por unidad temporal» (RF-09..16, RF-22, RF-24, RF-25, RF-26, RF-29). Backend implementado en `feat/chat-flujo-por-unidad-temporal` (pendiente de PR); front e integración pendientes. **Reemplaza** las reglas 1, 2, 4 y 6 de «Configuración y validación» y el cambio del 2026-11-22 en lo que se opongan.

1. **Un flujo por unidad.** `flujo_conversacion.id_unidad_temporal` (solo GRUPAL). A lo sumo un publicado por unidad; publicar archiva el anterior **de esa unidad**. Los flujos sin unidad se conservan, pero ya no inician sesiones ni se pueden publicar. Todo estudiante recorre el flujo grupal, también en modalidad personalizada.
2. **Día del nodo.** `nodos.dia_unidad` (1..N). Un nodo con día se habilita a las 00:00 de Colombia de ese día, corrido por las pausas (`cronograma.fn_apertura_dia_unidad_usuario`). Sin día (SOS, flujos anteriores) no espera. El contenido ya **no** bloquea. `disponibilidad` y `NODO_EN_ESPERA_CRONOGRAMA` conservan su forma.
3. **Avance implícito.** Por día y, dentro del día, por `orden`. Las transiciones mandan sobre el orden y no pueden ir a un día anterior.
4. **Contenidos.** Toman las fechas de su unidad (triggers); puede haber varios por unidad.
5. **Módulos.** Chat → cronograma por `UnidadesTemporalesChatPort` (reemplaza a `ConsultaHabilitacionContenidoPort`, retirado). El cronograma lee las conversaciones por `FlujosDeUnidadPort`.

**API (aditivo salvo donde se indica)**

| Ruta | Cambio |
| --- | --- |
| `POST /chat/admin/flujos` | `id_unidad_temporal?` (solo GRUPAL). La versión es la siguiente de la unidad |
| `GET /chat/admin/flujos` | Filtro `id_unidad_temporal`; los flujos devuelven `id_unidad_temporal` |
| Crear y editar nodo | `dia_unidad?`; al crear, `orden` es opcional (por defecto, el siguiente). Los nodos devuelven `dia_unidad` |
| `GET /chat/admin/catalogos` | `?id_unidad_temporal=` deja solo los contenidos que los nodos de la unidad pueden usar (≥ 1 recurso CHAT) |
| `POST /chat/sesiones/iniciar` | Inicia la primera unidad abierta sin completar. Al día: 200 con la última sesión completada y `siguiente_unidad: { id_unidad_temporal, nombre_unidad, orden_unidad, fecha_apertura }` o `programa_completado: true` (por defecto `null` y `false`). Ya no responde `PERFIL_INCOMPLETO` ni `FLUJO_NO_PUBLICADO` |
| `POST /cronograma` (asociar contenido a unidad) | Las fechas pasan a opcionales y se ignoran |
| `PATCH /cronograma/actualizar-disponibilidad-contenido` | **Retirada**: 409 `DISPONIBILIDAD_POR_UNIDAD` |

**Errores nuevos**

| HTTP | `codigo` | Cuándo |
| --- | --- | --- |
| 404 | `UNIDAD_TEMPORAL_NO_ENCONTRADA` | Crear un flujo en una unidad inexistente |
| 400 | `UNIDAD_SOLO_GRUPAL` | Unidad en un flujo personalizado |
| 422 | `FLUJO_SIN_UNIDAD` | Publicar un grupal sin unidad, o asignar día a un nodo de un flujo sin unidad |
| 422 | `DIA_UNIDAD_FUERA_DE_RANGO` | Día mayor que los de la unidad; `detalles.dias_unidad` |
| 422 | `CONTENIDO_FUERA_DE_UNIDAD` | Contenido de otra unidad o sin recursos del chat |
| 422 | `FLUJO_NO_AJUSTADO_A_UNIDAD` | Al publicar; `detalles`: `dias_unidad`, `nodos_sin_dia`, `nodos_fuera_de_rango`, `transiciones_a_dia_anterior`, `nodos_con_contenido_no_permitido` |
| 409 | `UNIDAD_NO_INICIADA` | Iniciar el chat antes de la primera unidad; `detalles.habilita_aprox` |
| 409 | `UNIDAD_CON_NODOS_FUERA_DE_RANGO` | Acortar una unidad por debajo del último día usado por sus flujos en borrador o publicados |
| 409 | `UNIDAD_CON_FLUJO_PUBLICADO` | Eliminar la unidad |
| 409 | `CONTENIDO_USADO_EN_FLUJO` | Desvincular un contenido usado por un nodo de un flujo en borrador o publicado |
| 422 | `UNIDADES_SIN_FLUJO_PUBLICADO` / `NODOS_FUERA_DE_UNIDAD` | Activar el cronograma; el mensaje nombra las unidades |

La captura de perfil (RF-27B) solo se exige al publicar el flujo de la **primera** unidad. Una unidad se completa una sola vez aunque se publique otra versión. Las sesiones pendientes de flujos anteriores se pueden terminar.

Migración: `prisma/migrations/20261208180000_chat_flujo_por_unidad_temporal`.

### 2026-12-10 · Un borrador por unidad temporal

Backend implementado en `feat/un-borrador-por-unidad` (pendiente de PR). Completa la regla 1 del cambio del 2026-12-08.

1. **Por unidad**: a lo sumo un PUBLICADO (ya existía), a lo sumo un **BORRADOR** y ARCHIVADO sin límite. El número de versión no se repite dentro de la unidad.
2. **Crear flujo** y **crear nueva versión** se rechazan si la unidad ya tiene un borrador: se abre ese borrador o se archiva. Con solo un publicado sí se puede crear un borrador desde cero.
3. **Los grupales nuevos exigen unidad.** Los grupales anteriores sin unidad se conservan y se pueden consultar, pero no se versionan: su copia nunca podría publicarse.

**API**

| Ruta | Cambio |
| --- | --- |
| `POST /chat/admin/flujos` y `POST /chat/administracion/flujos` (histórica) | GRUPAL: `id_unidad_temporal` pasa a obligatorio. 409 si la unidad ya tiene borrador |
| `POST /chat/admin/flujos/:id/clonar-version` | 409 si la unidad ya tiene borrador; 400 si el flujo es grupal sin unidad |

**Errores nuevos**

| HTTP | `codigo` | Cuándo |
| --- | --- | --- |
| 409 | `BORRADOR_EXISTENTE_EN_UNIDAD` | Crear o versionar con un borrador ya en la unidad. `detalles.id_flujo`: el borrador, para ofrecer «Abrir el borrador»; `null` si dos personas lo crearon a la vez y lo detectó la base |
| 400 | `UNIDAD_TEMPORAL_REQUERIDA` | Crear un grupal sin `id_unidad_temporal`, o versionar un grupal anterior sin unidad |

Migración: `prisma/migrations/20261210180000_chat_un_borrador_por_unidad` (índices `uq_flujo_borrador_unidad` y `uq_flujo_version_unidad`). Si la base ya tiene dos borradores en una unidad, se detiene con un mensaje que nombra las unidades; se archivan los que sobran y se vuelve a aplicar.
