# HU-395 · Diario: registrar entrada (RF-40 a RF-45)

**Versión:** v0.1 · **Estado:** borrador, pendiente de merge PR #106 (pasa a `IMPLEMENTADA` v1.0 cuando el PR entre a `develop`).

Documentado desde el código de `origin/feat/diario-registrar-entrada-rf40-rf45` (SHA `e5359d76c22a70ca8e0d5e584e17490d1165b44c`, PR #106). Nivel 1: describe lo que el código hace; no decide nada.

## Operación y acceso

- No hay prefijo global: la ruta completa es `@Controller('diario')` + el método.
- Rol `ESTUDIANTE` (`@Roles(Rol.ESTUDIANTE)`), guards `SessionAuthGuard` + `RolesGuard`: cookie de sesión. La identidad sale de la sesión (`id_usuario`); nunca del body.
- CSRF: header `X-CSRF-Token` **solo en el POST** (`CsrfSessionGuard`). Los GET no lo piden.
- Los 3 endpoints responden `Cache-Control: no-store`.
- Convención: `snake_case`, **sin envoltura `{ data }`** (el JSON de éxito es el cuerpo directo).
- Error de dominio: sobre `{ status, codigo, mensaje, detalle? }` (filtro `RegistroDiarioFilter`). Usa `status` y `mensaje` (no `statusCode`/`message`; ver A-020).
- 401 y 403 de guard (sesión, rol, CSRF) **no** pasan por ese filtro: salen con el sobre estándar de Nest `{ statusCode, message, error }`, sin `codigo`. El frontend lee ese `message` por A-020. El 403 de consentimiento sí usa el sobre de diario.
- Los 3 endpoints exigen consentimiento informado vigente (`diario.consentimiento_vigente`): sin él, 403 `DIARIO_CONSENTIMIENTO_NO_VIGENTE`.

| Verbo y ruta | Éxito | CSRF |
|---|---|---|
| `GET /diario/configuracion` | 200 | No |
| `GET /diario/catalogos/estados-emocionales` | 200 | No |
| `POST /diario/entradas` | 201 | Sí |

No existen `PUT`, `PATCH` ni `DELETE` sobre `/diario/entradas` ni `/diario/entradas/:id`: Nest responde 404 (sin ruta). La entrada también es inmutable en la base (triggers `DR004`).

## 1. `GET /diario/configuracion`

Sin request. 200:

```json
{
  "limite_palabras": 100,
  "tamano_pagina": 20,
  "tamano_pagina_maximo": 100,
  "max_guias_visualizar": 3,
  "nube_max_seleccion": 3
}
```

Todos enteros, leídos de `diario.parametro_entero(...)` (los valores del ejemplo son los del contrato del líder; los reales salen de la base). Errores: 401, 403 `DIARIO_CONSENTIMIENTO_NO_VIGENTE`, 503 `DIARIO_NO_DISPONIBLE` (fallo de base).

## 2. `GET /diario/catalogos/estados-emocionales`

Sin request. 200, solo los valores **activos de la versión vigente**, ordenados por `orden`:

```json
{
  "version": 1,
  "items": [
    { "codigo_estado": "ANSIOSO", "etiqueta": "Ansioso", "orden": 1 },
    { "codigo_estado": "NO_SEGURO", "etiqueta": "No estoy seguro", "orden": 6 }
  ]
}
```

Errores: 401, 403 `DIARIO_CONSENTIMIENTO_NO_VIGENTE`, 503 `DIARIO_CATALOGO_NO_VIGENTE` (no hay versión vigente), 503 `DIARIO_NO_DISPONIBLE`.

## 3. `POST /diario/entradas`

### Request

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| `contenido_texto` | string | Sí | `@IsString`. Se normaliza a NFC en el servidor. Debe tener entre 1 y `limite_palabras` palabras. |
| `codigo_estado` | string | Sí | `@IsString`. Debe ser un código activo de la versión vigente del catálogo. |
| `nivel_deseo_consumo` | entero 1-5, `null` o ausente | Según regla de deseo | `@Allow`; lo valida el caso de uso. |
| `deseo_no_seguro` | boolean | No (ausente equivale a `false`) | `@Allow`; lo valida el caso de uso. Debe ser el booleano `true`/`false`; cualquier otro tipo da 400 `DIARIO_DESEO_INVALIDO`. |
| `id_sugerencia` | UUID o `null` | No | `@IsOptional @IsUUID`. Sugerencia aceptada del usuario que aún no tiene entrada. |
| `conteo_cliente_palabras` | entero >= 0 o `null` | No | `@IsOptional @IsInt @Min(0) @Max(2147483647)`. |

**Regla de deseo** (error único `DIARIO_DESEO_INVALIDO`):
- `deseo_no_seguro: true` **y** `nivel_deseo_consumo` `null` o ausente: válido (se guarda nivel `null`).
- `deseo_no_seguro: false` (o ausente) **y** `nivel_deseo_consumo` entero de 1 a 5: válido.
- Cualquier otra combinación (nivel fuera de rango, decimal, texto, ambos presentes, ninguno): 400 `DIARIO_DESEO_INVALIDO`. El nivel debe ser un `number` JSON entero: un string numérico (`"3"`) da 400 `DIARIO_DESEO_INVALIDO`, porque el DTO usa `@Allow` sin transformación y el caso de uso exige `typeof nivel === 'number'`. También si el CHECK de la base devuelve `23514`.

**Conteo de palabras.** El servidor cuenta con `diario.contar_palabras` (ICU, texto NFC): secuencias de letras o dígitos Unicode, con guion o apóstrofe (`'`, `’`, `-`) entre segmentos. Manda siempre el servidor. `conteo_cliente_palabras` es solo informativo: si difiere del conteo del servidor se escribe un evento `DISCREPANCIA_CONTEO` en `diario.auditoria_entradas` (con ambos números) y la entrada **se acepta igual** si el conteo del servidor es válido. No viaja en la respuesta.

**Campos no declarados: 400.** `ValidationPipe` global (`whitelist` + `forbidNonWhitelisted`): `fecha_hora_registro`, `fecha`, `id_usuario`, `id_entrada` u otro campo extra en el body dan 400 (sin `codigo`). La fecha la pone la base.

Ejemplo:

```json
{
  "contenido_texto": "Hoy sentí ansiedad después de clase pero no consumí.",
  "codigo_estado": "ANSIOSO",
  "nivel_deseo_consumo": 3,
  "deseo_no_seguro": false,
  "id_sugerencia": null,
  "conteo_cliente_palabras": 9
}
```

### Respuesta 201

```json
{
  "id_entrada": "5b0e8c1a-7d2f-4e63-9a1b-2c3d4e5f6a7b",
  "fecha_hora_registro": "2026-11-28T20:50:12.000Z"
}
```

`fecha_hora_registro` es ISO 8601 UTC con milisegundos (`toISOString()`). Efectos en una sola transacción: fila en `entradas`, fila en `entradas_contenido` y evento en el outbox (sin el texto).

### Errores

| HTTP | `codigo` | Caso | `mensaje` |
|---|---|---|---|
| 400 | `DIARIO_TEXTO_FUERA_DE_LIMITE` | Más de `limite_palabras` (100 pasa, 101 falla). Incluye `detalle: { "palabras": n, "limite": n }`. | «La entrada supera el máximo de palabras.» |
| 400 | `DIARIO_TEXTO_FUERA_DE_LIMITE` | Texto vacío o sin palabras (`detalle.palabras = 0`). | «La entrada debe contener al menos una palabra.» |
| 400 | `DIARIO_ESTADO_EMOCIONAL_INVALIDO` | `codigo_estado` inexistente o fuera de la versión vigente (ver nota). | «El estado emocional seleccionado no está disponible.» |
| 400 | `DIARIO_DESEO_INVALIDO` | Regla de deseo incumplida. | «Selecciona un nivel de deseo entre 1 y 5 o indica que no estás seguro.» |
| 400 | (sin `codigo`) | `ValidationPipe`: tipo incorrecto, campo faltante, campo no permitido, `id_sugerencia` no UUID, `conteo_cliente_palabras` negativo o no entero. Sobre estándar de Nest: `{ statusCode, message, error }`. | texto de class-validator |
| 401 | (sin `codigo` de diario) | Sin sesión válida. | n/a |
| 403 | `DIARIO_CONSENTIMIENTO_NO_VIGENTE` | Sin consentimiento informado vigente. | «Debe aceptar el consentimiento informado para usar el diario.» |
| 403 | (sin `codigo` de diario) | Rol distinto de `ESTUDIANTE`, o `X-CSRF-Token` ausente o inválido. | n/a |
| 409 | `DIARIO_SUGERENCIA_INVALIDA` | La sugerencia no existe, no es del usuario, no fue aceptada o ya tiene una entrada. | «La sugerencia no existe, no fue aceptada o ya tiene una entrada.» |
| 503 | `DIARIO_CATALOGO_NO_VIGENTE` | No hay versión vigente del catálogo (`DR006`). | «El catálogo de estados emocionales no está disponible.» |
| 503 | `DIARIO_NO_DISPONIBLE` | Cualquier otro fallo de base o resultado inesperado. | «El diario no está disponible temporalmente.» |

Sobre de error de diario:

```json
{
  "status": 400,
  "codigo": "DIARIO_TEXTO_FUERA_DE_LIMITE",
  "mensaje": "La entrada supera el máximo de palabras.",
  "detalle": { "palabras": 101, "limite": 100 }
}
```

`detalle` solo aparece en `DIARIO_TEXTO_FUERA_DE_LIMITE`. Orden práctico: el DTO se valida primero (400 de `ValidationPipe`), luego la regla de deseo, y después el consentimiento y los chequeos de base (estado, texto, sugerencia).

**Catálogo «desactivado».** Un código desactivado o que pertenece a una versión no vigente **no** da 503: da 400 `DIARIO_ESTADO_EMOCIONAL_INVALIDO`. El 503 `DIARIO_CATALOGO_NO_VIGENTE` solo ocurre cuando no hay ninguna versión vigente (afecta al GET del catálogo y al POST).

## Diferencias con el contrato de Taiga

| # | Tema | Taiga (líder) | Código en PR #106 |
|---|---|---|---|
| D1 | Request del POST | No incluye `conteo_cliente_palabras` | Campo opcional `conteo_cliente_palabras` (la discrepancia solo se audita; manda el servidor). |
| D2 | Códigos de error | Solo 400 `DIARIO_TEXTO_FUERA_DE_LIMITE`, 403, 409 y 503 del catálogo | Además 400 `DIARIO_ESTADO_EMOCIONAL_INVALIDO`, 400 `DIARIO_DESEO_INVALIDO`, 400 de `ValidationPipe`, 401, 403 de rol/CSRF, 503 `DIARIO_NO_DISPONIBLE`. |
| D3 | 403 de consentimiento | Solo en el POST | También en los 2 GET. |
| D4 | Texto vacío | Sin mensaje propio | Mismo `codigo` con mensaje «La entrada debe contener al menos una palabra.» y `detalle.palabras = 0`. |
| D5 | `fecha_hora_registro` | Ejemplo `2026-11-28T20:50:12Z` | ISO UTC con milisegundos: `2026-11-28T20:50:12.000Z`. |
| D6 | Catálogo desactivado (ST-398) | «Una versión del catálogo desactivada da 400» | 400 `DIARIO_ESTADO_EMOCIONAL_INVALIDO` para el código fuera de la versión vigente; 503 solo sin versión vigente. |
| D7 | PUT/PATCH/DELETE (ST-398) | «404 o 405» | 404 (no hay rutas). |
| D8 | 401/403 de guards | No especificado | Salen de los guards (no del filtro de diario) con su propia forma. |

## Diferencias con el RF

El RF manda sobre el contrato. Estas diferencias se **reportan, no se resuelven aquí**; el contrato describe lo que el código hace.

| # | Tema | RF | Código en PR #106 | Aclaración |
|---|---|---|---|---|
| D9 | Texto, entrada vacía | RF-40/45: «La entrada del diario no puede estar vacía.» | «La entrada debe contener al menos una palabra.» | A-083 |
| D10 | Texto, sobre el límite | RF-45: «El contenido de la entrada supera el límite de palabras permitido. Por favor, reduzca el contenido antes de continuar.» | «La entrada supera el máximo de palabras.» | A-083 |
| D11 | Texto, estado inválido | RF-42: «El estado emocional seleccionado no es válido.» | «El estado emocional seleccionado no está disponible.» | A-083 |
| D12 | Fallo de persistencia | HTTP 500, con textos distintos entre sí: RF-40 «No fue posible registrar la entrada del diario. Intente nuevamente.»; RF-44 «No fue posible registrar la entrada del diario. Intente nuevamente más tarde.» y, para el timestamp, «No fue posible completar el registro de la entrada en este momento. Intente nuevamente.»; RF-45 «No fue posible registrar la entrada del diario en este momento. Intente nuevamente más tarde.» | 503 `DIARIO_NO_DISPONIBLE`, «El diario no está disponible temporalmente.» | A-089 |
| D13 | PUT/PATCH/DELETE | RF-46: 405 «Las entradas del diario no pueden ser modificadas una vez registradas.» (editar) y «Las entradas del diario no pueden ser eliminadas una vez registradas.» (eliminar); al administrador, «No tiene permisos para modificar o eliminar entradas del diario.»; cada intento queda en la bitácora de auditoría | 404 de Nest, sin cuerpo de diario. Al no haber ruta, la API no audita el intento | A-084 |
| D14 | Estado emocional faltante | RF-42: «Debe seleccionar un estado emocional para continuar.» | 400 de `ValidationPipe` sin `codigo` (texto técnico de class-validator) | A-090 |
| D15 | Deseo faltante frente a inválido | RF-103, respuesta del servidor: FA-1 (sin respuesta) «Debe seleccionar un nivel de deseo de consumo para continuar.»; FA-2 (valor inválido) «El nivel de deseo de consumo debe ser un valor válido dentro de la escala definida.». FA-2 incluye «ninguno», que FA-1 trata como sin respuesta | Un solo `DIARIO_DESEO_INVALIDO`, «Selecciona un nivel de deseo entre 1 y 5 o indica que no estás seguro.» | A-090 |

## Propuesta (BORRADOR, nivel 2) · 2026-12-02

Origen: INT-M02-395 (int-contract-checker, ronda 1) · Decide: `@leandroEstiven`. Nada de esto está implementado.

| # | Cambio | Tipo | Por qué |
|---|---|---|---|
| P1 | Usar como `mensaje` en `RegistroDiarioFilter` los textos literales del RF citados en D9 (vacío), D10 (límite) y D11 (estado inválido). | Aditivo (cambio de texto; `codigo` y HTTP no cambian) | D9 a D11. El frontend decide por `codigo` y muestra el `mensaje`, no se rompe. Obliga a actualizar los textos que afirma `test/diario/registro-entrada.e2e-spec.ts`. |
| P2 | Separar deseo faltante de inválido: nuevo `codigo` `DIARIO_DESEO_FALTANTE` (400) cuando `nivel_deseo_consumo` es `null` o está ausente **y** `deseo_no_seguro` está ausente o es `false`; `DIARIO_DESEO_INVALIDO` para el resto. Textos de RF-103 FA-1 y FA-2 citados en D15. Opcional. | Aditivo (`codigo` nuevo, mismo HTTP 400) | D15. Un cliente que solo conozca `DIARIO_DESEO_INVALIDO` vería un `codigo` desconocido: avisar al frontend antes del merge. Obliga a actualizar el e2e, que hoy espera `DIARIO_DESEO_INVALIDO` también en el caso «ninguno». |
| P3 | Para `codigo_estado` ausente, en lugar del 400 de `ValidationPipe`, devolver `DIARIO_ESTADO_EMOCIONAL_FALTANTE` con el texto de RF-42 (D14). El DTO debe dejar llegar la ausencia (y `null`) al caso de uso. Opcional. | `codigo` nuevo, mismo HTTP 400; **cambia el sobre** de ese error, de `{ statusCode, message, error }` a `{ status, codigo, mensaje }` | D14. |

D12 (500 o 503) y D13 (404 o 405) no se proponen: los decide el equipo (A-089, A-084) y pueden cambiar el RF en vez del código.

## Cambios

### v0.1 · 2026-12-02 · Primera versión, documentada desde el código (HU #395)

Transcripción del comportamiento de PR #106 (SHA `e5359d76`). Pasa a v1.0 `IMPLEMENTADA` al mergear el PR.

Ampliación 2026-12-02 (sigue v0.1): diferencias contra el RF (D9 a D15), sobre de Nest en 401/403, aclaración de la regla de deseo y sección de propuesta.

Ampliación 2026-12-03 (sigue v0.1): textos y auditoría del RF en D12, D13 y D15; precisiones de P1 a P3.

## Trazabilidad

- HU #395 (ST-397 FE, ST-398 INT). RF-40 a RF-45 (RF-45: texto no vacío y dentro del límite). Módulo M-2 Diario.
- Código: `src/modules/diario/` (`RegistroDiarioController`, `RegistroDiarioFilter`, casos de uso, `PrismaRegistroDiarioRepository`). Migración `20261201200000_diario_registro_rf40_rf45` (`diario.contar_palabras` con ICU y envoltura `diario.registrar_entrada` de 7 parámetros); triggers y función base en `20261128152453_modulo_diario` y sus `fix`.
- Pruebas: e2e `test/diario/registro-entrada.e2e-spec.ts` (PR #106).
- Pendiente: merge del PR #106 y verificar que `develop` coincide con este SHA.
