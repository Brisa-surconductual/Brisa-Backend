# Diseño: banco de mensajes de notificación (M07: RF-84, RF-85, RF-86; M08: RF-138)

Estado: **pendiente de aprobación**.

## 1. Intención

El equipo de psicología necesita administrar los textos de las notificaciones sin
tocar código. Esos textos se ven en la pantalla bloqueada, así que no pueden
delatar que la persona está dejando de vapear. El banco es la base del resto de
M07: sin mensajes activos no hay nada que enviar.

## 2. Alcance

Incluye:
- Base de datos, reglas y casos de uso en el módulo `notificaciones`.
- Conexión con las rutas que M08 ya expone en `/admin/notificaciones/*`
  (hoy responden `MODULO_NOTIFICACIONES_NO_DISPONIBLE`).
- Ajustes mínimos en M08 para que su contrato cumpla los RF.
- La pantalla de RF-138 en el módulo administrativo del frontend.

No incluye:
- Selección y envío (RF-90, RF-94), parámetros (RF-87 a RF-89), historial (RF-95).
- Los textos definitivos: los escribe psicología.

## 3. Enfoques considerados

| Enfoque | A favor | En contra |
|---|---|---|
| **A. M07 implementa la interfaz de M08 (elegido)** | Permisos, CSRF y auditoría (RF-123) ya hechos; es lo que pide RF-138 | Hay que ajustar código de M08 |
| B. Rutas propias en M07 | No toca M08 | Duplica permisos y auditoría; las rutas de M08 quedan sin uso |

## 4. Reglas

### Mensaje
| Campo | Regla |
|---|---|
| tipo | `RECORDATORIO_USO`, `PREVENCION_RECAIDA`, `MOTIVACIONAL`, `ACOMPANAMIENTO_EMOCIONAL`, `RACHA_EN_PAUSA`, `CELEBRACION_LOGRO` |
| contenido | Obligatorio, recortado, máximo 160 caracteres. Texto fijo: se rechaza `{` o `}` |
| estado | `INACTIVO` al crear; `ACTIVO` solo por la acción de activar |
| momentos | Subconjunto sin repetidos de `MANANA`, `TARDE`, `NOCHE`, `FIN_DE_SEMANA`; puede estar vacío si está inactivo |

- **Crear o editar un mensaje inactivo** con un término restringido se permite;
  lo que se bloquea es activarlo (RF-85).
- **Activar** exige, en la misma transacción: al menos un momento (RF-86), que
  exista lista de términos (RF-85) y que el contenido no contenga ninguno.
- **Editar un mensaje activo** vuelve a validar. Si el cambio incumple, se
  rechaza y el mensaje queda como estaba.
- **Inactivar** siempre se permite, aunque sea el último activo de su tipo.
- **No se borran** mensajes: el historial (RF-95) los referenciará.
- Se guarda quién creó y quién editó, y cuándo, y la fecha de la última
  validación. La justificación del cambio la registra la auditoría de M08.

### Términos restringidos
- La comparación ignora mayúsculas y tildes (la `ñ` se conserva) y busca
  **palabras o frases completas**: «vape» no coincide con «vapor». Las variantes
  («vapeo», «vapear», «vapeando») se agregan a la lista.
- Guardar la lista la **reemplaza** completa, sin duplicados. Una lista vacía es
  inválida (`LISTA_TERMINOS_INVALIDA`).
- No es retroactiva. La respuesta incluye `mensajes_activos_afectados` (id,
  contenido y términos detectados) para que la persona decida (RF-85).
- Activar y guardar la lista se bloquean entre sí, para que ningún mensaje se
  active contra una lista vieja.
- Lista inicial (la debe revisar psicología): vape, vapes, vapeo, vapear,
  vapeando, vapeador, vaper, vapers, cigarrillo, cigarrillos, cigarro, fumar,
  fumando, nicotina, pod, pods.

## 5. Datos

En el esquema `notificaciones`, con migración nueva:
- `mensajes_notificacion`: id, tipo, contenido, estado, momentos (arreglo),
  validado_en, creado_en, creado_por, actualizado_en, actualizado_por. La base
  impide un `ACTIVO` sin momentos o sin validación.
- `terminos_restringidos`: término y su forma normalizada (única).
- `configuracion_terminos`: una sola fila con quién y cuándo actualizó la lista.

Permisos para `dev_backend`, `brisa_rw`, `dba` **y `brisa_app`**. Nadie recibe
`DELETE` sobre los mensajes.

## 6. Piezas

- `modules/notificaciones`: reglas puras (contenido, momentos, términos), casos
  de uso, repositorio y los errores propios. Exporta los casos de uso.
- `modules/administrativo/infrastructure/notificaciones`: adaptador que cumple
  `MensajesNotificacionPort` llamando a M07 y traduce sus errores.
  `AdministrativoModule` importa `NotificacionesModule`.
- M08, cambios de contrato:
  - Tipos: se agregan `RACHA_EN_PAUSA` y `CELEBRACION_LOGRO`.
  - Estados: se quita `BORRADOR`.
  - `momentos_entrega` en crear, editar y listar. Editar solo los momentos es válido.
  - Código nuevo `CONTENIDO_NO_PERMITIDO` y reglas de RF-86
    (`MOMENTO_INVALIDO`, `MENSAJE_ACTIVO_SIN_MOMENTO`).
  - `mensajes_activos_afectados` al guardar la lista.
  - Se actualiza `docs/CONTRATO_RF138_RF139_GESTION_CONTENIDO.md`.

## 7. Pantalla (RF-138, módulo administrativo)

El código vive en `features/notifications` (igual que chat y cronograma guardan
sus pantallas administrativas); administración solo aporta el menú y la ruta.
Entrada nueva
«Notificaciones» en el menú, ruta `/app/administrativo/notificaciones`, con dos
pestañas en una sola vista.

```
[ Mensajes ]  [ Términos restringidos ]

Tipo: [Todos]   Estado: [Todos]                 [+ Nuevo mensaje]
"Un paso a la vez. Aquí estamos."
Motivacional · Mañana, Noche · Activo           [Editar] [Desactivar]
"¿Cómo va tu día?"
Recordatorio de uso · sin momento · Inactivo    [Editar] [Activar]
                                                [< 1 de 3 >]
```

- **Formulario** (crear y editar): tipo, texto con contador de 160, casillas de
  momentos y justificación opcional.
- **Activar bloqueado:** se muestra el motivo junto al mensaje: términos
  detectados, falta de momento o lista sin configurar.
- **Desactivar** pide confirmación.
- **Términos:** un término por línea. Al guardar, lista los mensajes activos que
  contienen términos nuevos, con acceso a editarlos o desactivarlos.
- Estados de carga, vacío y error con reintento; si M07 falla (503) se avisa sin
  perder lo escrito.
- Reglas del repo: una llamada por archivo en `api/`, página delgada con hooks,
  componentes compartidos (`Button`, `TextField`, `SelectField`, `Checkbox`,
  `ConfirmationDialog`), `tokens.css`, iconos `lucide-react`, textos en español.
- La pantalla no decide las reglas: muestra lo que responde el servidor.

## 8. Errores

Los códigos y textos son los de RF-84, RF-85, RF-86 y RF-138:
400 (incompleto, contenido no permitido, momento inválido, activo sin momento,
términos restringidos con `terminos_detectados`, lista inválida), 404 (mensaje o
lista inexistente), 403 (sin permiso, ya cubierto por M08) y 500 (guardado).

## 9. Pruebas

- Reglas puras: normalización y coincidencia de términos, contenido y momentos.
- Casos de uso con repositorio en memoria: cada transición y cada rechazo.
- HTTP de M08 conectado a M07: recorrido crear → activar → inactivar.
- Migración y consultas SQL en un PostgreSQL local, **probando con un rol
  equivalente a `brisa_app`**.
- Frontend (Vitest): llamadas a la API, reglas de la pantalla, componentes en
  cada estado y el menú administrativo.

## 10. Decisiones que necesitan confirmación

1. **Sin estado `BORRADOR`.** RF-84 dice que hay dos estados y que se crea
   `INACTIVO`; el proceso de RF-138 todavía dice `BORRADOR` (y M08 lo siguió).
   Se propone seguir RF-84 y corregir RF-138 en el Excel.
2. **Máximo 160 caracteres.** Los RF no fijan longitud; más largo se corta en la
   pantalla bloqueada.
3. **Lista inicial de términos** cargada por la migración. Sin lista no se puede
   activar ningún mensaje.
4. **Cambios en M08**, incluida una entrada nueva en su menú: avisar a quien
   lleva ese módulo antes de integrarlos.
