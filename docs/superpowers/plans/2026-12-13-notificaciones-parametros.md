# Plan: horarios y límites de notificaciones (RF-87, RF-88, RF-89 + pantalla RF-137)

## Contexto
El coordinador debe poder definir las reglas de envío, iguales para todos los estudiantes. Hoy el módulo 8 ya recibe estos datos, pero los entrega a un simulador que los olvida al reiniciar y acepta valores prohibidos. No existe pantalla. Al terminar, las reglas quedan **guardadas y validadas** en el módulo 7. **Cumplirlas** (contar envíos, esperar horas, respetar franjas) llega con el motor de envío.

## Qué podrá configurar
| Ajuste | Valor inicial | Permitido |
|---|---|---|
| Máximo al día, entre semana | 2 | 1 a 2 |
| Máximo al día, fin de semana | 3 | 1 a 3 |
| Horas mínimas entre notificaciones | 3 | 3 a 12, enteras |
| Franjas mañana / tarde / noche | 07:00–11:59, 12:00–17:59, 18:00–21:59 | HH:MM, inicio antes del fin, sin cruzarse |
| Encendido por franja (entre semana y fin de semana) | todas | al menos una en cada uno |

Hora de Colombia. El fin de semana usa las mismas horas.

## Cómo se reparte
- **Módulo 7:** guarda y valida.
- **Módulo 8:** permisos, auditoría y "el valor cambió mientras editaba". Ya existe; solo se cambia el simulador por el módulo 7.
- **Pantalla:** tercera pestaña **"Horarios y límites"** en "Notificaciones".

## Punto de partida
Los dos repos están en `develop`, al día con el remoto y sin cambios pendientes. En ambos se crea la rama `feat/notificaciones-parametros` desde `develop` y se trabaja en las carpetas de siempre.

Reglas: sin commits, sin migraciones en Neon, sin editar `schema.prisma`, prueba primero y que falle antes de escribir el código.

## Pasos

### 1. Reglas (backend, `src/modules/notificaciones`)
- `domain/parametros.types.ts` y `domain/policies/parametros.policy.ts`.
- Las validaciones se trasladan de `administrativo/infrastructure/notificaciones/mock-parametros-notificacion.adapter.ts`, con estos ajustes: límites máximos 2 y 3, intervalo de 3 a 12, y el texto de solapamiento tal como lo da RF-89. Se conservan los códigos `VALOR_PARAMETRO_INVALIDO`, `FORMATO_HORA_INVALIDO`, `HORARIO_FRANJA_INVALIDO`, `FRANJAS_SOLAPADAS`, `SIN_FRANJA_HABILITADA`.

### 2. Guardar en la base
- Migración `20261214120000_notificaciones_parametros`: tabla `notificaciones.parametros_notificacion` (`tipo`, `valor` jsonb, `actualizado_por`, `actualizado_en`), sembrada con los tres valores iniciales y permisos para `brisa_app` (leer y actualizar), siguiendo la migración del banco.
- `application/use-cases/gestionar-parametros-notificacion.use-case.ts` (`obtener`, `actualizar(actor, tipo, nuevo, anteriorEsperado)`), repositorio abstracto, versión en memoria para pruebas y versión Prisma que bloquea la fila antes de comparar y guardar.
- `parametros-notificacion.module.ts`, separado del envío como `banco-mensajes.module.ts`.

### 3. Conectar con el módulo 8
- `administrativo/infrastructure/notificaciones/m07-parametros-notificacion.adapter.ts`: implementa `ParametrosNotificacionPort` y traduce los errores a `RechazoConfiguracionError`.
- Cambiar el proveedor en `administrativo/infrastructure/administrativo.providers.ts` y **borrar el simulador de parámetros y su prueba** (código del módulo 8 que queda sin uso).
- Se reutilizan sin cambios `ConfiguracionNotificacionesController`, sus casos de uso y `aplicar-cambio-configuracion.ts`.

### 4. Datos de la pantalla (frontend, `features/notifications`)
- `types/notificationSettings.js`, `services/notificationSettings.js` (validación y resumen en palabras).
- `api/getNotificationSettings.js` y `api/updateNotificationSetting.js` sobre `GET /admin/configuracion/notificaciones` y `PUT …/:tipo_parametro` (`valor_nuevo`, `valor_anterior_esperado`, `justificacion_cambio`).

### 5. Pantalla
- Tres bloques, cada uno con su "Guardar": franjas, máximo diario e intervalo. Arriba, un resumen ("Entre semana: hasta 2 al día, con 3 horas entre una y otra, de 07:00 a 21:59").
- Componentes en `features/notifications/components/`, hook `useNotificationSettings.js`, y pestaña nueva en `NotificationContentPage.jsx` (ruta y menú ya existen).
- Si otra persona cambió el valor, se avisa y se recarga; si falla el guardado, no se pierde lo escrito. Las flechas del teclado mueven entre pestañas.

## Casos que la revisión final debe comprobar
1. Dos personas guardan a la vez: solo gana una y la otra recibe el aviso.
2. 11:59 y 12:00 no se cruzan; 12:00 y 12:00 sí.
3. Apagar todas las franjas del fin de semana se rechaza.
4. Textos, decimales o campos vacíos se rechazan con mensaje claro, no con error 500.
5. Un rechazo deja la configuración anterior intacta.

## Verificación
- Backend: `npx jest` completo, `tsc`, `nest build`, `eslint`; repositorio probado en un PostgreSQL local desechable conectando como `brisa_app`; arranque de la aplicación con el módulo conectado.
- Frontend: `npm test`, `eslint`, `npm run build`.
- Al final, un revisor independiente sobre todos los cambios y una pasada de correcciones.
- A mano (cuando la migración esté en la base que uses): cambiar un valor, reiniciar el backend, comprobar que se conserva y que aparece en Auditoría.

## Fuera de este plan
Hacer cumplir las reglas al enviar (motor, historial RF-95 y vigencias RF-97).
