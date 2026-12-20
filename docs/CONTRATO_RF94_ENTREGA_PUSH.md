# RF-94 — Entrega push (infraestructura)

## Estado

BORRADOR (`feat/notificaciones-configuracion`). Solo la parte técnica de RF-94: suscripciones y envío con reintentos. Las reglas de negocio (RF-87 a RF-93, RF-95 y RF-96 a RF-102) no están aquí.

## Canal

Solo Web Push (PWA) con claves VAPID. Las claves y el contacto se leen de `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT`. Si faltan, el módulo arranca pero el envío queda deshabilitado (causa `PUSH_NO_CONFIGURADO`).

## Rutas

Estudiante con sesión. CSRF en todas (`X-CSRF-Token`). `Cache-Control: no-store`.

| Ruta | Cuerpo | Respuesta |
|---|---|---|
| `POST /notificaciones/suscripciones` | `PushSubscription.toJSON()`: `{ endpoint, keys: { p256dh, auth } }` y, al renovar, `endpoint_anterior` | `200 { suscrita: true }` |
| `POST /notificaciones/suscripciones/verificar` | `{ endpoint }` | `200 { suscrita: boolean }` |
| `POST /notificaciones/suscripciones/baja` | `{ endpoint }` | `204` |
| `POST /notificaciones/prueba` | sin cuerpo | `200` con el resultado del envío; `404 NOTIFICACIONES_RUTA_NO_DISPONIBLE` si no está habilitada |

- Un usuario puede tener varias suscripciones (una por dispositivo o navegador). Registrar un `endpoint` que ya existe lo reasigna al usuario de la sesión.
- Por seguridad, el `endpoint` debe ser `https`, de máximo 2048 caracteres y de un servicio push conocido (Google, Mozilla, Apple, Microsoft). Si no, `400 NOTIFICACIONES_SUSCRIPCION_INVALIDA`.
- `POST /notificaciones/prueba` solo funciona con `NOTIFICACIONES_RUTA_PRUEBA=true` y `NODE_ENV` distinto de `production`.

## Caso de uso para los módulos de envío

`EnviarNotificacionPushUseCase.execute({ idNotificacion, idUsuario, payload: { cuerpo, destino? }, ttlSegundos, urgencia?, topic? })` (exportado por `NotificacionesModule`).

Devuelve `{ idNotificacion, estado, causa, intentos, entregadoEn }`:

| Estado | Significado |
|---|---|
| `ENTREGADA` | Al menos un servicio push aceptó la notificación. No garantiza que el usuario la vea. |
| `PENDIENTE` | Hubo un error transitorio; el reintento está programado. |
| `FALLIDA` | Error definitivo. Causas: `SUSCRIPCION_NO_REGISTRADA`, `SUSCRIPCION_INVALIDA`, `MAX_REINTENTOS_ALCANZADO`, `PAYLOAD_INVALIDO`, `PUSH_RECHAZADO`, `PUSH_NO_CONFIGURADO`. |
| `EXPIRADA` | Venció el tiempo de vida. Causas: `TTL_EXPIRADO_EN_INVOCACION`, `TTL_EXPIRADO_EN_REINTENTO`. |

- **Idempotencia:** si `idNotificacion` ya existe, devuelve su estado actual sin enviar otra vez.
- **TTL:** `ttlSegundos <= 0` devuelve `EXPIRADA` sin intentar. El TTL restante viaja en el encabezado `TTL` y limita los reintentos.
- **Reintentos:** retroceso exponencial `PUSH_RETARDO_BASE_SEGUNDOS × 2^(n-1)` (30 s, 60 s, 120 s) hasta `PUSH_MAX_REINTENTOS` (3). Se descarta el reintento si el retardo alcanza el TTL restante. Una tarea cada 15 s procesa los pendientes y es segura con varias instancias (`FOR UPDATE SKIP LOCKED`).
- **Respuestas del servicio push:** 201 → aceptada; 404 o 410 → la suscripción se elimina y no se reintenta; 429, 408, 5xx, red o timeout → transitorio; otros 4xx → rechazo definitivo.
- Se envía a todas las suscripciones del usuario. El `topic` por defecto es el `idNotificacion` sin guiones.
- El contenido del push es JSON: `{ id_notificacion, titulo, cuerpo, destino }`. El service worker lo muestra y, al tocarlo, abre `destino` (`CHAT`, `DIARIO`, `GAMIFICACION` o `PARTICIPANTES`). `titulo` es siempre "Brisa" (RF-170): lo pone el sistema (`domain/policies/notificacion.policy.ts`) y también aplica a envíos ya encolados. `EnviarNotificacionPushUseCase` es la única entrada para todos los tipos.

## Datos

Esquema `notificaciones` (migración `notificaciones_push_base`): `suscripciones_push` y `envios_push`. `envios_push` es la cola técnica de entrega; el historial de RF-95 es otro requerimiento y todavía no existe.

## Pendiente (otros requerimientos)

- RF-97: si los reintentos se agotan por indisponibilidad del servicio push y el mensaje sigue vigente, aquí el envío queda `FALLIDA` con `MAX_REINTENTOS_ALCANZADO`; el paso a la cola de RF-97 se define con ese requerimiento.
- RF-95 y el contador diario de RF-87 los actualiza el módulo invocante con el resultado de este caso de uso.
