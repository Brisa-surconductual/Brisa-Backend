# Banco de mensajes de notificación — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Psicología crea, edita, activa y desactiva mensajes de notificación y la lista de términos restringidos desde la app.

**Architecture:** La lógica y los datos viven en `modules/notificaciones` (M07). M08 conserva sus rutas y auditoría; un adaptador en `administrativo/infrastructure` cumple `MensajesNotificacionPort` llamando a M07. La pantalla es de la opción de menú y la ruta son de administración, pero su código vive en `features/notifications`.

**Tech Stack:** NestJS, Prisma con SQL directo, PostgreSQL, Jest; React 19, Vitest (entorno `node`).

**Spec:** `docs/superpowers/specs/2026-12-13-banco-mensajes-notificacion-design.md`

## Global Constraints

- **Sin commits**: el usuario los hace. Cada tarea termina con `git status`.
- Rama `feat/notificaciones-banco-mensajes` en ambos repos, creada desde `develop`.
- No ejecutar migraciones contra la base compartida (Neon); solo en un PostgreSQL local desechable.
- `prisma/schema.prisma` no se edita (lo genera CI).
- Tipos: `RECORDATORIO_USO`, `PREVENCION_RECAIDA`, `MOTIVACIONAL`, `ACOMPANAMIENTO_EMOCIONAL`, `RACHA_EN_PAUSA`, `CELEBRACION_LOGRO`.
- Estados: `ACTIVO`, `INACTIVO` (se crea `INACTIVO`). Momentos: `MANANA`, `TARDE`, `NOCHE`, `FIN_DE_SEMANA`.
- Contenido: máximo 160 caracteres, sin `{` ni `}`. Se cuenta por caracteres visibles (`[...texto].length`), igual en servidor y pantalla.
- Textos de error: los de RF-84, RF-85, RF-86 y RF-138.
- Textos de interfaz en español, `tokens.css`, `lucide-react`, sin emojis. Una llamada por archivo en `api/`, sin barriles en `api/`.

## Review Focus

1. Un término escondido con tildes, mayúsculas o signos («¡Vapéo!») debe bloquear la activación (Task 1).
2. Guardar la lista mientras alguien activa un mensaje: nunca queda activo un mensaje contra la lista vieja (Task 3).
3. Doble clic en «Activar» o «Desactivar»: responde éxito sin error (Task 2).
4. Editar un mensaje activo que hoy incumple la lista nueva: se rechaza y queda como estaba (Task 2).
5. Emojis y espacios sobrantes: el contador de la pantalla y el límite del servidor coinciden (Tasks 1 y 6).

---

### Task 1: Reglas puras del banco

**Files:**
- Create: `src/modules/notificaciones/domain/mensajes.types.ts`
- Create: `src/modules/notificaciones/domain/policies/mensaje.policy.ts`
- Create: `src/modules/notificaciones/domain/policies/terminos.policy.ts`
- Test: los `.spec.ts` junto a cada política

**Interfaces — Produces:**
```ts
// mensajes.types.ts
export const TIPOS_MENSAJE, ESTADOS_MENSAJE, MOMENTOS_ENTREGA; // tuplas `as const`
export type TipoMensaje, EstadoMensaje, MomentoEntrega;
export interface MensajeBanco {
  idMensaje: string; tipo: TipoMensaje; contenido: string; estado: EstadoMensaje;
  momentos: MomentoEntrega[]; validadoEn: Date | null; creadoEn: Date; actualizadoEn: Date;
}
export type CodigoBancoMensajes =
  | 'MENSAJE_INCOMPLETO' | 'CONTENIDO_NO_PERMITIDO' | 'MOMENTO_INVALIDO'
  | 'MENSAJE_ACTIVO_SIN_MOMENTO' | 'TERMINOS_RESTRINGIDOS'
  | 'LISTA_TERMINOS_INVALIDA' | 'LISTA_TERMINOS_NO_CONFIGURADA' | 'MENSAJE_NO_ENCONTRADO';
export class BancoMensajesError extends ExcepcionDominio {
  constructor(codigo: CodigoBancoMensajes, terminosDetectados?: string[]);
  readonly codigo; readonly terminosDetectados: string[];
  // tipo: NO_ENCONTRADO para MENSAJE_NO_ENCONTRADO y LISTA_TERMINOS_NO_CONFIGURADA; resto SOLICITUD_INVALIDA
}
// mensaje.policy.ts
export const LONGITUD_MAXIMA_CONTENIDO = 160;
export function prepararContenido(valor: string): string;          // recorta; MENSAJE_INCOMPLETO | CONTENIDO_NO_PERMITIDO
export function prepararMomentos(valor: string[]): MomentoEntrega[]; // sin repetidos, en el orden de MOMENTOS_ENTREGA; MOMENTO_INVALIDO
// terminos.policy.ts
export function normalizarTexto(valor: string): string;
export function detectarTerminos(contenido: string, terminos: string[]): string[]; // devuelve los términos tal como están en la lista
export function prepararTerminos(valor: string[]): string[];       // recorta, sin duplicados normalizados, máx. 60 c/u; LISTA_TERMINOS_INVALIDA si queda vacía
```

- [ ] **Step 1: Escribir las pruebas**

```ts
it.each(['¡Vapéo!', 'VAPEO', 'sin  vapeo.', 'vapeo'])('detecta "%s"', (t) =>
  expect(detectarTerminos(t, ['vapeo'])).toEqual(['vapeo']));
it('no coincide dentro de otra palabra', () =>
  expect(detectarTerminos('El vapor del café', ['vape', 'vapo'])).toEqual([]));
it('conserva la ñ', () =>
  expect(detectarTerminos('Un año más', ['ano'])).toEqual([]));
it('reconoce frases con espacios de más', () =>
  expect(detectarTerminos('deja el   vaper hoy', ['el vaper'])).toEqual(['el vaper']));
it('lista vacía o en blanco es inválida', () =>
  expect(() => prepararTerminos([' ', ''])).toThrow(BancoMensajesError));
it('quita duplicados normalizados', () =>
  expect(prepararTerminos(['Vapeo', ' vapéo '])).toEqual(['Vapeo']));
it('cuenta caracteres visibles', () => {
  expect(prepararContenido(` ${'🙂'.repeat(160)} `)).toHaveLength(320);
  expect(() => prepararContenido('a'.repeat(161))).toThrow('CONTENIDO_NO_PERMITIDO');
});
it.each(['Hola {nombre}', 'x }'])('rechaza marcadores: %s', (t) =>
  expect(() => prepararContenido(t)).toThrow('CONTENIDO_NO_PERMITIDO'));
it('momentos: ordena, quita repetidos y rechaza desconocidos', () => {
  expect(prepararMomentos(['NOCHE', 'MANANA', 'NOCHE'])).toEqual(['MANANA', 'NOCHE']);
  expect(() => prepararMomentos(['MADRUGADA'])).toThrow('MOMENTO_INVALIDO');
});
```
(El mensaje de `BancoMensajesError` es su código, para que `toThrow('CODIGO')` funcione.)

- [ ] **Step 2:** `pnpm test notificaciones/domain` → FALLA (módulos inexistentes).
- [ ] **Step 3: Implementar.** Normalización:

```ts
export function normalizarTexto(valor: string): string {
  return valor
    .toLowerCase()
    .normalize('NFD')
    .replace(/(?<!n)̃|[̀-̂̄-ͯ]/g, '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();
}
```
La coincidencia escapa el término normalizado y usa límites `(?<![\p{L}\p{N}])…(?![\p{L}\p{N}])` con la bandera `u`.

- [ ] **Step 4:** `pnpm test notificaciones/domain` → PASA.
- [ ] **Step 5:** `git status`.

---

### Task 2: Casos de uso

**Files:**
- Create: `src/modules/notificaciones/domain/repositories/banco-mensajes.repository.ts`
- Create: `src/modules/notificaciones/application/use-cases/gestionar-banco-mensajes.use-case.ts`
- Create: `src/modules/notificaciones/infrastructure/banco-mensajes.en-memoria.ts` (doble para pruebas)
- Test: `gestionar-banco-mensajes.use-case.spec.ts`

**Interfaces — Consumes:** Task 1.

**Produces:**
```ts
export interface FiltroMensajes { tipo?: TipoMensaje; estado?: EstadoMensaje; offset: number; limit: number }
export interface CambioMensaje {
  tipo: TipoMensaje; contenido: string; estado: EstadoMensaje;
  momentos: MomentoEntrega[]; validadoEn: Date | null;
}
export abstract class BancoMensajesRepository {
  abstract listar(f: FiltroMensajes): Promise<{ items: MensajeBanco[]; total: number }>;
  abstract crear(actor: string, nuevo: CambioMensaje): Promise<MensajeBanco>;
  /** Bloquea el mensaje y la lista; `decidir` corre dentro de la transacción. null si no existe. */
  abstract modificar(actor: string, id: string,
    decidir: (actual: MensajeBanco, terminos: string[] | null) => CambioMensaje): Promise<MensajeBanco | null>;
  abstract obtenerTerminos(): Promise<{ terminos: string[]; actualizadoEn: Date } | null>;
  /** Reemplaza la lista y devuelve la anterior y los mensajes activos, en la misma transacción. */
  abstract reemplazarTerminos(actor: string, terminos: string[]):
    Promise<{ anteriores: string[]; actualizadoEn: Date; activos: MensajeBanco[] }>;
}

@Injectable() export class GestionarBancoMensajesUseCase {
  listar(f: FiltroMensajes);
  crear(actor: string, e: { tipo: TipoMensaje; contenido: string; momentos?: string[] }): Promise<MensajeBanco>;
  editar(actor: string, id: string, e: { tipo?: TipoMensaje; contenido?: string; momentos?: string[] }): Promise<MensajeBanco>;
  activar(actor: string, id: string): Promise<MensajeBanco>;
  inactivar(actor: string, id: string): Promise<MensajeBanco>;
  obtenerTerminos(): Promise<{ terminos: string[]; actualizadoEn: Date }>;
  actualizarTerminos(actor: string, terminos: string[]): Promise<{
    terminos: string[]; actualizadoEn: Date;
    afectados: { idMensaje: string; contenido: string; terminos: string[] }[] }>;
}
```

- [ ] **Step 1: Escribir las pruebas** (con el repositorio en memoria, lista inicial `['vapeo']`):
  - `crear` devuelve `INACTIVO`; con término restringido también se crea.
  - `activar` sin momentos → `MENSAJE_ACTIVO_SIN_MOMENTO`; sin lista → `LISTA_TERMINOS_NO_CONFIGURADA`; con término → `TERMINOS_RESTRINGIDOS` y `terminosDetectados: ['vapeo']`, sigue `INACTIVO`; válido → `ACTIVO` con `validadoEn`.
  - `activar` dos veces e `inactivar` dos veces → éxito (Review Focus 3).
  - `editar` un activo con término o dejando `momentos: []` → error y el mensaje queda igual.
  - Tras agregar un término nuevo, `editar` solo los momentos de un activo afectado → `TERMINOS_RESTRINGIDOS` (Review Focus 4).
  - `actualizarTerminos` devuelve como afectados solo los activos con términos **nuevos**; los mensajes siguen `ACTIVO`.
  - `editar`/`activar` con id inexistente → `MENSAJE_NO_ENCONTRADO`; `obtenerTerminos` sin lista → `LISTA_TERMINOS_NO_CONFIGURADA`.
- [ ] **Step 2:** `pnpm test gestionar-banco-mensajes` → FALLA.
- [ ] **Step 3: Implementar.** `activar`, `editar` e `inactivar` pasan una función `decidir` a `modificar`; lanzar dentro de ella deja el mensaje intacto.
- [ ] **Step 4:** misma orden → PASA.
- [ ] **Step 5:** `git status`.

---

### Task 3: Migración y repositorio PostgreSQL

**Files:**
- Create: `prisma/migrations/20261213120000_notificaciones_banco_mensajes/migration.sql`
- Create: `src/modules/notificaciones/infrastructure/prisma-banco-mensajes.repository.ts`
- Test: `src/modules/notificaciones/infrastructure/prisma-banco-mensajes.repository.spec.ts` (`describe.skip` si falta `BANCO_TEST_DATABASE_URL`)
- Modify: `src/modules/notificaciones/notificaciones.module.ts` (proveer repositorio y caso de uso; exportar `GestionarBancoMensajesUseCase`)

**Interfaces — Consumes:** `BancoMensajesRepository`. **Produces:** `PrismaBancoMensajesRepository`.

- [ ] **Step 1: Migración.** En `notificaciones`: enums `tipo_mensaje_enum`, `estado_mensaje_enum`, `momento_entrega_enum`; tablas
  - `mensajes_notificacion(id_mensaje uuid PK default gen_random_uuid(), tipo, contenido varchar(320), estado default 'INACTIVO', momentos momento_entrega_enum[] default '{}', validado_en, creado_en, creado_por uuid, actualizado_en, actualizado_por uuid)`, FK de autor a `usuario.usuarios`, `CHECK (estado = 'INACTIVO' OR (cardinality(momentos) > 0 AND validado_en IS NOT NULL))`, índice `(tipo, estado)`.
  - `terminos_restringidos(normalizado varchar(120) PK, termino varchar(120) NOT NULL, posicion int NOT NULL)`.
  - `configuracion_terminos(unica boolean PK default true CHECK (unica), actualizado_en timestamptz NOT NULL, actualizado_por uuid NULL)`.
  - Semilla: la fila de configuración y los términos `vape, vapes, vapeo, vapear, vapeando, vapeador, vaper, vapers, cigarrillo, cigarrillos, cigarro, fumar, fumando, nicotina, pod, pods`.
  - Grants a `dev_backend`, `brisa_rw`, `brisa_app` (si existen): `USAGE` del esquema; mensajes `SELECT, INSERT, UPDATE(tipo, contenido, estado, momentos, validado_en, actualizado_en, actualizado_por)`; términos `SELECT, INSERT, DELETE`; configuración `SELECT, UPDATE`. A `dba`, `ALL`.
  - El `varchar(320)` es holgado a propósito: PostgreSQL cuenta puntos de código y el límite de 160 lo aplica la política.
- [ ] **Step 2: Escribir la prueba de integración**: crear → listar con filtro y paginación; `modificar` con `decidir` que lanza no cambia la fila; `reemplazarTerminos` devuelve anteriores y activos; y
```ts
it('no activa contra una lista vieja', async () => {
  // Se lanzan a la vez: activar (cuyo `decidir` usa detectarTerminos) y
  // reemplazarTerminos(['paso']) sobre un mensaje que dice «Un paso».
  // Resultado válido: o el reemplazo lo ve en `activos`, o la activación falla.
});
```
- [ ] **Step 3: Base local desechable** (scratchpad): `initdb`, `pg_ctl start` en el puerto 5544, crear rol `brisa_app LOGIN`, `usuario.usuarios(id_usuario uuid PK)` con un usuario y `GRANT` de lectura, aplicar `notificaciones_push_base`, `notificaciones_permisos_brisa_app` y la nueva como superusuario.
- [ ] **Step 4:** `BANCO_TEST_DATABASE_URL=postgresql://brisa_app@localhost:5544/brisa_test pnpm test prisma-banco-mensajes` → FALLA (repositorio inexistente).
- [ ] **Step 5: Implementar** con `$transaction` y `$queryRaw`: `modificar` toma `FOR SHARE` sobre `configuracion_terminos` y `FOR UPDATE` sobre el mensaje, en ese orden; `reemplazarTerminos` toma `FOR UPDATE` sobre `configuracion_terminos` antes de leer los activos. Arreglos de enum con `::notificaciones.momento_entrega_enum[]` al escribir y `::text[]` al leer.
- [ ] **Step 6:** misma orden → PASA conectada como `brisa_app`. Detener el servidor con `pg_ctl stop`.
- [ ] **Step 7:** `git status`.

---

### Task 4: Conexión con M08

**Files (en `src/modules/administrativo`):**
- Create: `infrastructure/notificaciones/m07-mensajes-notificacion.adapter.ts` (+ spec)
- Modify: `domain/results/mensajes-notificacion.ts`, `presentation/dto/mensajes-notificacion.dto.ts`, `application/use-cases/gestionar-mensajes-notificacion.use-case.ts`, `application/exceptions/gestion-contenido.exception.ts`, `presentation/filters/contrato-excepciones.ts`, `infrastructure/gestion-contenido.providers.ts`, `administrativo.module.ts`
- Modify: `presentation/controllers/gestion-contenido.http.spec.ts`, `docs/CONTRATO_RF138_RF139_GESTION_CONTENIDO.md`

**Interfaces — Consumes:** `GestionarBancoMensajesUseCase`, `BancoMensajesError`.

**Produces (contrato HTTP que usa el frontend):**
```ts
// GET /admin/notificaciones/mensajes?tipo_mensaje&estado&offset&limit
{ items: { id_mensaje, estado, tipo_mensaje, contenido_mensaje, momentos_entrega: string[], fecha_actualizacion }[], total, offset, limit }
// POST {tipo_mensaje, contenido_mensaje, momentos_entrega?, justificacion_cambio?} -> 201 {id_mensaje, estado:'INACTIVO'}
// PATCH :id  (cualquiera de tipo_mensaje, contenido_mensaje, momentos_entrega) -> 200
// POST :id/activar | :id/inactivar -> 200
// GET terminos-restringidos -> {terminos, fecha_actualizacion, aplica_retroactivamente:false}
// PUT {terminos, justificacion_cambio?} -> lo anterior + mensajes_activos_afectados:
//   {id_mensaje, contenido_mensaje, terminos_detectados}[]
// Error: {status, codigo, mensaje, terminos_detectados?}
```

- [ ] **Step 1: Pruebas.** En el spec HTTP: quitar `BORRADOR`; agregar `momentos_entrega` (crear, editar solo momentos); tipos nuevos aceptados; y reemplazar el caso «sin proveedores responde 503» para mensajes por un recorrido con `GestionarBancoMensajesUseCase` real y el repositorio en memoria (la narrativa sigue en 503):
  crear → `201 INACTIVO`; activar sin momento → `400 MENSAJE_ACTIVO_SIN_MOMENTO`; `PATCH` momentos → activar → `200 ACTIVO`; guardar término presente → `200` con un afectado; crear con término y activar → `400 TERMINOS_RESTRINGIDOS` con `terminos_detectados`.
  En el spec del adaptador: un error no controlado del caso de uso → `ERROR_GUARDAR_MENSAJE` (o `ERROR_GUARDAR_TERMINOS`).
- [ ] **Step 2:** `pnpm test gestion-contenido m07-mensajes` → FALLA.
- [ ] **Step 3: Implementar.** Códigos nuevos y sus textos:

| Código | Tipo | Mensaje |
|---|---|---|
| `CONTENIDO_NO_PERMITIDO` | SOLICITUD_INVALIDA | El contenido del mensaje no cumple con los lineamientos definidos. |
| `MOMENTO_INVALIDO` | SOLICITUD_INVALIDA | Uno o más momentos de entrega seleccionados no son válidos. |
| `MENSAJE_ACTIVO_SIN_MOMENTO` | SOLICITUD_INVALIDA | Un mensaje activo debe tener al menos un momento de entrega válido asociado. |
| `ERROR_GUARDAR_MENSAJE` | FALLO_INTERNO | No fue posible guardar el mensaje de notificación. |
| `ERROR_GUARDAR_TERMINOS` | FALLO_INTERNO | No fue posible actualizar la lista de términos restringidos. |

  `AdministrativoModule` importa `NotificacionesModule`; el proveedor de `MensajesNotificacionPort` pasa a `useClass: M07MensajesNotificacionAdapter`.
- [ ] **Step 4:** `pnpm test administrativo notificaciones`, `npx tsc --noEmit -p tsconfig.build.json`, `npx nest build` y `npx eslint src/modules/notificaciones src/modules/administrativo` → sin errores. Arrancar no es necesario; el build detecta ciclos de importación solo en parte, así que añadir al spec del adaptador una compilación de `Test.createTestingModule` con `NotificacionesModule` y el adaptador.
- [ ] **Step 5:** actualizar el contrato y `git status`.

---

### Task 5: Frontend — datos y reglas de pantalla

**Files (en `Brisa-Frontend/src/features/notifications`):**
- Create: `types/notificationMessages.js`
- Create: `services/notificationMessages.js` (+ test)
- Create: `api/listNotificationMessages.js`, `createNotificationMessage.js`, `updateNotificationMessage.js`, `activateNotificationMessage.js`, `deactivateNotificationMessage.js`, `getRestrictedTerms.js`, `saveRestrictedTerms.js`
- Test: `api/notificationMessagesApi.test.js`

**Interfaces — Consumes:** contrato HTTP de Task 4.

**Produces:**
```js
// types: MESSAGE_TYPES y DELIVERY_MOMENTS = [{ value, label }], MESSAGE_STATE, MAX_CONTENT_LENGTH = 160, PAGE_SIZE = 20
contentLength(text)                 // [...text.trim()].length
validateMessageForm({ type, content, moments })  // { type?, content? } en español; {} si es válido
toMessagePayload({ type, content, moments, reason }) // tipo_mensaje, contenido_mensaje, momentos_entrega, justificacion_cambio (omitida si vacía)
parseTerms(text)                    // una línea por término, recortadas, sin vacías
toMessageError(error)               // { codigo, mensaje, terminos: string[], status }
// api: listNotificationMessages({ type, state, offset, signal }) -> { items:[{id,type,content,state,moments,updatedAt}], total, offset }
// createNotificationMessage(values), updateNotificationMessage(id, values), activateNotificationMessage(id),
// deactivateNotificationMessage(id), getRestrictedTerms({signal}) -> { terms, updatedAt }
// saveRestrictedTerms(terms) -> { terms, updatedAt, affected:[{id,content,terms}] }
// Todas lanzan el objeto de toMessageError.
```

- [ ] **Step 1:** crear la rama: `git switch -c feat/notificaciones-banco-mensajes`.
- [ ] **Step 2: Pruebas** (api con `apiClient` simulado): rutas y verbos exactos; el filtro «todos» no envía parámetro; `activate` con 400 conserva `terminos_detectados`; `contentLength(' 🙂🙂 ') === 2`; `parseTerms('a\n\n b \r\n') → ['a','b']`; sin tipo o sin texto hay error de formulario; 161 caracteres → error.
- [ ] **Step 3:** `npx vitest run notificationMessages` → FALLA.
- [ ] **Step 4: Implementar.**
- [ ] **Step 5:** misma orden → PASA. `git status`.

---

### Task 6: Frontend — pantalla, ruta y menú

**Files (en `Brisa-Frontend/src`):**
- Create: `features/notifications/components/{NotificationMessageCard,NotificationMessageForm,RestrictedTermsEditor}/` (`.jsx`, `index.js`, `.test.jsx`)
- Create: `features/notifications/pages/NotificationContentPage/{NotificationContentPage.jsx,index.js,hooks/useMessageBank.js,hooks/useRestrictedTerms.js}` (+ test de la página)
- Modify: `features/notifications/index.js`, `app/router/AppRouter.jsx` (ruta `administrativo/notificaciones`), `app/layouts/AdminLayout/adminNavigation.js` y su test (sección `NOTIFICACIONES`, etiqueta «Notificaciones», icono `Bell`, entre Chat y Auditoría)

**Interfaces — Consumes:** Task 5.

**Produces:**
```js
<NotificationMessageCard message busy error onEdit onActivate onDeactivate />
<NotificationMessageForm initialValues saving error onSubmit onCancel />
<RestrictedTermsEditor value saving error affected onChange onSave />
export function NotificationContentPage()  // pestañas «Mensajes» y «Términos restringidos»
```

- [ ] **Step 1: Pruebas** (`renderToStaticMarkup`, navegación):
  - Tarjeta: inactivo ofrece «Activar», activo «Desactivar»; sin momentos dice «sin momento»; con error `TERMINOS_RESTRINGIDOS` muestra los términos con `role="alert"`.
  - Formulario: 6 tipos, 4 casillas, contador `n/160`, «Guardar» deshabilitado mientras guarda.
  - Términos: lista los afectados con su texto y términos.
  - Página: estados de carga, vacío y error con «Reintentar».
  - Menú: ocho secciones en orden y `/app/administrativo/notificaciones` marca la suya.
- [ ] **Step 2:** `npx vitest run Notification adminNavigation` → FALLA.
- [ ] **Step 3: Implementar.** Página delgada; el estado vive en los hooks. Crear y editar en un panel dentro de la página; desactivar pide `ConfirmationDialog`; un fallo al guardar conserva lo escrito; al cambiar un filtro se vuelve a `offset=0` y, si una página queda vacía tras desactivar, se retrocede una.
- [ ] **Step 4:** `npm test`, `npx eslint` sobre lo tocado, `npm run build` → PASA (las pruebas de rendimiento de RF-142 pueden fallar con la suite completa; repetirlas solas).
- [ ] **Step 5: Comprobación manual** (requiere la migración en la base del backend, acordada con el equipo): entrar como administrativo, crear, intentar activar con «vapeo», corregir y activar.
- [ ] **Step 6:** `git status` en ambos repos.
