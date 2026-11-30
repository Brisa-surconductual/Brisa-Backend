# RF-128 y RF-129 — Seguimiento individual: perfil y historial de alertas

**Versión:** v1.0 · **Estado:** IMPLEMENTADA

Documenta lo que hace hoy el código de `origin/develop` (`15ed6c5`). No lo cambia. Las diferencias con los RF están en «Propuesta de cambios». M05 todavía no publica RF-77, RF-63 ni RF-68: los datos salen de un adaptador simulado (ver «M05 simulado»).

## Operación y acceso

Los dos endpoints viven en `SeguimientoIndividualController` (`@Controller('admin/participantes/:codigo_participante')`). No hay prefijo global de rutas.

| Método y ruta                                                      | Éxito     | Descripción                                                |
| ------------------------------------------------------------------ | --------- | ---------------------------------------------------------- |
| `GET /admin/participantes/:codigo_participante/perfil-seguimiento` | 200 · 204 | Perfil de seguimiento individual en solo lectura (RF-128). |
| `GET /admin/participantes/:codigo_participante/alertas`            | 200 · 204 | Historial de alertas paginado en solo lectura (RF-129).    |

Acceso, igual en los dos:

- Sesión por cookie con alcance `COMPLETA` (`SessionAuthGuard`, `SessionScopeGuard`). Roles: `ADMINISTRATIVO` y `COORDINADOR_PSI` (`RolesGuard`); cualquier otro rol recibe 403.
- Permiso individual (`@RequierePermisoIndividual(ACCESO_INDIVIDUAL)`): un `ADMINISTRATIVO` necesita un permiso vigente con alcance `ACCESO_INDIVIDUAL` sobre ese participante (HU-336 / RF-04). `COORDINADOR_PSI` pasa sin permiso (`PermisoIndividualGuard`). Sin permiso: 403 `SIN_PERMISO_INDIVIDUAL`, y el intento queda en la bitácora como `INTENTO_ACCESO_NO_AUTORIZADO`.
- CSRF: no se exige `X-CSRF-Token` (solo lectura).
- `Cache-Control: no-store` en los dos (`@Header`). No lo llevan los errores de las guardas (401 y 403), que ocurren antes del controlador.
- Nombres de campo en `snake_case`; sin envoltura `{ data }`; fechas ISO 8601 UTC tal como las entrega M05.
- Solo lectura: no existe ninguna ruta de escritura sobre estas alertas en este controlador. La marca «atendida» es otro endpoint (RF-147, gestión de alertas).
- Cada consulta se audita en la misma transacción (`CONSULTA_PARTICIPANTE`, severidad `ALTA`; recursos `PERFIL_SEGUIMIENTO_INDIVIDUAL` y `HISTORIAL_ALERTAS_PARTICIPANTE`). Si esa escritura falla, la respuesta es 500 sin datos. Los 404, 409 y 503 se registran como fallidos.
- El orden de las guardas es sesión → alcance → rol → permiso individual. Por eso, para un `ADMINISTRATIVO` sin permiso, un código con formato inválido responde 403 y no 400.

## Request

### Parámetro de ruta `:codigo_participante`

`CodigoParticipanteDtoRequest`: se recorta y se pasa a mayúsculas; 1 a 16 caracteres, `^[A-Z0-9-]+$`. Formato inválido: 400 (sobre estándar de Nest, ver Errores). Un código bien formado que no corresponde a un participante: 404.

### Query de `GET …/alertas`

`HistorialAlertasDtoRequest`. `whitelist` + `forbidNonWhitelisted` del `ValidationPipe` global: un parámetro de más es 400.

| Parámetro | Tipo   | Obligatorio | Regla                                    |
| --------- | ------ | ----------- | ---------------------------------------- |
| `offset`  | entero | No (`0`)    | Solo dígitos; `>= 0`. Sin tope superior. |
| `limit`   | entero | No (`20`)   | Solo dígitos; de 1 a 100.                |

`GET …/perfil-seguimiento` no declara query: los parámetros se ignoran (200). La regla anterior solo vale para `…/alertas`.

## Respuesta

### 200 · `GET …/perfil-seguimiento`

`PerfilSeguimientoDtoResponse`.

| Campo                    | Tipo                                                                         | Nota                                                                                                                          |
| ------------------------ | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `codigo_participante`    | string                                                                       | El que informa M05; el backend comprueba que coincide con el solicitado (sin distinguir mayúsculas), si no, 409.              |
| `indicadores_adherencia` | `{ tasa_adherencia: number, dias_con_registro: number }`                     |                                                                                                                               |
| `indicadores_progreso`   | `{ nivel_progreso: string, unidades_completadas: number }`                   | `nivel_progreso`: `INICIAL`, `EN_AVANCE`, `AVANZADO`, `COMPLETADO` (valores del enum de dominio; el DTO lo tipa como string). |
| `tendencia_consumo`      | string                                                                       | `REDUCCION`, `ESTABLE`, `INCREMENTO`, `NO_CALCULADA`.                                                                         |
| `alertas_activas`        | arreglo de `{ id_alerta, tipo_alerta, fecha_generacion, estado_resolucion }` | Pueden venir alertas ya `ATENDIDA` si M-8 las atendió (ver «Estado de resolución»).                                           |
| `fecha_actualizacion`    | string ISO 8601                                                              |                                                                                                                               |
| `modo_consulta`          | string                                                                       | Siempre `SOLO_LECTURA`.                                                                                                       |

```json
{
  "codigo_participante": "P-0A1B2C3D",
  "indicadores_adherencia": {
    "tasa_adherencia": 0.72,
    "dias_con_registro": 18
  },
  "indicadores_progreso": {
    "nivel_progreso": "EN_AVANCE",
    "unidades_completadas": 4
  },
  "tendencia_consumo": "REDUCCION",
  "alertas_activas": [
    {
      "id_alerta": "0a1b2c3d-1111-4222-8333-444455556666",
      "tipo_alerta": "INACTIVIDAD",
      "fecha_generacion": "2026-11-20T14:00:00Z",
      "estado_resolucion": "ACTIVA"
    }
  ],
  "fecha_actualizacion": "2026-11-22T05:00:00Z",
  "modo_consulta": "SOLO_LECTURA"
}
```

### 200 · `GET …/alertas`

`HistorialAlertasDtoResponse`.

| Campo                       | Tipo                      | Nota                                                                        |
| --------------------------- | ------------------------- | --------------------------------------------------------------------------- |
| `items`                     | arreglo                   | Nunca vacío en un 200 (vacío = 204).                                        |
| `items[].id_alerta`         | string UUID               |                                                                             |
| `items[].tipo_alerta`       | string                    | `CRAVING_ELEVADO` (RF-63) o `INACTIVIDAD` (RF-68).                          |
| `items[].fuente_alerta`     | string                    | `RF-63` o `RF-68`.                                                          |
| `items[].fecha_generacion`  | string ISO 8601           |                                                                             |
| `items[].estado_resolucion` | string                    | `ACTIVA`, `PENDIENTE`, `EN_REVISION`, `RESUELTA`, `DESCARTADA`, `ATENDIDA`. |
| `items[].fecha_resolucion`  | string ISO 8601 \| `null` | `null` si no hay. Para `ATENDIDA` es la fecha de atención en M-8.           |
| `total`                     | entero                    | Total de alertas del participante según M05 (no de la página).              |
| `offset`                    | entero                    | El pedido.                                                                  |
| `limit`                     | entero                    | El pedido (no el número de elementos devueltos).                            |
| `modo_consulta`             | string                    | Siempre `SOLO_LECTURA`.                                                     |

```json
{
  "items": [
    {
      "id_alerta": "0a1b2c3d-1111-4222-8333-444455556666",
      "tipo_alerta": "INACTIVIDAD",
      "fuente_alerta": "RF-68",
      "fecha_generacion": "2026-11-20T14:00:00Z",
      "estado_resolucion": "RESUELTA",
      "fecha_resolucion": "2026-11-21T08:00:00Z"
    },
    {
      "id_alerta": "0a1b2c3d-7777-4888-9999-aaaabbbbcccc",
      "tipo_alerta": "CRAVING_ELEVADO",
      "fuente_alerta": "RF-63",
      "fecha_generacion": "2026-11-12T22:15:00Z",
      "estado_resolucion": "ATENDIDA",
      "fecha_resolucion": "2026-11-13T09:00:00Z"
    }
  ],
  "total": 2,
  "offset": 0,
  "limit": 20,
  "modo_consulta": "SOLO_LECTURA"
}
```

### 204 · sin contenido

Sin cuerpo (`responderSinContenido`). Casos:

- Perfil: M05 no tiene perfil del participante.
- Alertas: M05 no tiene alertas del participante, **o** M05 devolvió una página sin elementos (p. ej. `offset >= total`). Un cliente no puede distinguir «sin alertas» de «página fuera de rango».

Los mensajes internos de los RF («No existe perfil de seguimiento disponible…», «El participante no cuenta con alertas registradas.») no viajan en la respuesta: el 204 no tiene cuerpo.

### Orden

Los elementos de `items` van ordenados por `fecha_generacion` descendente (la más reciente primero), pero **solo dentro de la página**: M05 pagina antes de que el backend ordene, así que no hay un orden global entre páginas. Un elemento con fecha no interpretable queda en una posición no determinada.

### Estado de resolución

Prioridad (`SeguimientoIndividualService.resolverEstados`):

1. `ATENDIDA`, con `fecha_resolucion` = fecha de atención, si la alerta figura en `alertas_gestion_admin` para ese participante (RF-147, gestión local de M-8).
2. El estado que informa M05.
3. `ACTIVA` si M05 no informa ninguno (`fecha_resolucion` = `null`).

El enum tiene seis valores; RF-129 enumera solo cuatro (`ACTIVA`, `EN_REVISION`, `RESUELTA`, `DESCARTADA`). `PENDIENTE` y `ATENDIDA` no están en el RF (aclaración A-082, que se registra en el PR del frontend de la HU #342).

## Errores

Cuatro sobres distintos, según quién lanza el error. Sigue abierta la convención del campo de texto (A-020).

**Sobre del dominio** (`SeguimientoIndividualException`, errores de negocio y de la fuente): `{ "status": <HTTP>, "codigo": "<CODIGO>", "mensaje": "<texto>" }`. El mismo sobre usa el 403 del permiso individual.

| HTTP | `codigo`                      | Caso                                                                           | `mensaje` literal                                                                                        |
| ---- | ----------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| 403  | `SIN_PERMISO_INDIVIDUAL`      | `ADMINISTRATIVO` sin permiso vigente `ACCESO_INDIVIDUAL` sobre el participante | «No tiene permisos para consultar perfiles de seguimiento individuales.» (el mismo texto en los dos GET) |
| 404  | `PARTICIPANTE_NO_ENCONTRADO`  | El código no corresponde a un participante                                     | «El participante seleccionado no existe.»                                                                |
| 409  | `INCONSISTENCIA_PARTICIPANTE` | M05 devolvió datos de otro participante                                        | «No fue posible mostrar la información solicitada.»                                                      |
| 503  | `M05_NO_DISPONIBLE`           | M05 no responde en 2 s o falla                                                 | «El módulo de seguimiento no se encuentra disponible en este momento.»                                   |
| 500  | `ERROR_CONSULTA_SEGUIMIENTO`  | Cualquier otro fallo (incluida la auditoría)                                   | «No fue posible consultar el seguimiento individual del participante.»                                   |

**Sobre estándar de Nest** (sin `codigo`), fuera del dominio:

| HTTP | Forma                                                                                                                            | Caso                                                                                                                  |
| ---- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 400  | `{ "statusCode": 400, "error": "Bad Request", "message": ["<detalle>", …] }`                                                     | `ValidationPipe`: código con formato inválido, `offset`/`limit` fuera de rango o no numéricos, parámetro desconocido. |
| 401  | `{ "statusCode": 401, "error": "Unauthorized", "message": "No existe una sesión activa. Por favor, inicie sesión nuevamente." }` | Sin sesión o sesión vencida.                                                                                          |
| 403  | `{ "statusCode": 403, "error": "Forbidden", "message": "No tienes permisos para realizar esta acción." }`                        | Rol no permitido (`RolesGuard`). **Sin `codigo`.**  |
| 403  | `{ "statusCode": 403, "error": "Forbidden", "message": "La sesión actual no tiene alcance para acceder a esta funcionalidad." }` | Alcance de sesión insuficiente (`SessionScopeGuard`). **Sin `codigo`.**                                                                    |

Reglas del 409: se compara `codigo_participante` de la respuesta de M05 con el solicitado. En el historial se compara una vez por respuesta (el campo está en la lista, no en cada alerta). Con 204 no hay comparación.

## Reglas que viven fuera del controlador

- Tiempo límite de 2 s para M05 (`consultarFuenteConLimite`); superado, o con excepción, es 503.
- No hay trigger ni función en base de datos que cambie la respuesta; solo se lee `alertas_gestion_admin` para `ATENDIDA`.

## M05 simulado

`SeguimientoIndividualPort` está atado a `MockSeguimientoIndividualAdapter` hasta que M05 publique RF-77, RF-63 y RF-68 (`administrativo.providers.ts`). Cada participante tiene dos alertas deterministas (`INACTIVIDAD` del 2026-11-20 y `CRAVING_ELEVADO` del 2026-11-12), así que `total` es 2 y no hay paginación real que probar. Variables de entorno: `SIMULAR_M5_CAIDO=true` (503), `SIMULAR_INCONSISTENCIA_M5=true` (409), `SIMULAR_M5_SIN_DATOS=true` (204), `MOCK_M5_DELAY_MS` (retardo, 150 ms por omisión). El contrato de la forma no cambiará cuando llegue el adaptador real.

## Propuesta de cambios (BORRADOR · 2026-11-30)

Origen: HU #342 / INT-M08-342 (diferencias RF ↔ backend) · Decide: @leandroEstiven

| #   | Cambio                                                                                                                                                                                                                                                                                                                                                                        | Tipo                                                                                                         | Por qué                                                                                                   |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| P1  | `GET …/alertas`: el 403 por falta de permiso usa el mensaje de RF-129 «No tiene permisos para consultar el historial de alertas del participante.» (hoy usa el de RF-128 en los dos GET). En `consultarAlertas`, `@RequierePermisoIndividual(ACCESO_INDIVIDUAL, { mensaje: … })` con constante propia.                                                                        | Aditivo (cambia solo el texto del `mensaje`; `codigo` y HTTP iguales)                                        | RF-129, flujo alterno «Usuario administrativo sin permisos».                                              |
| P2  | Textos del 500 (`ERROR_CONSULTA_SEGUIMIENTO`) distintos por endpoint: perfil «No fue posible cargar el perfil de seguimiento individual.»; historial «No fue posible cargar el historial de alertas del participante.» (hoy los dos usan «No fue posible consultar el seguimiento individual del participante.»). Implica un `codigo` o un parámetro de mensaje por consulta. | Aditivo (mismo `codigo` y HTTP; cambia el texto, o `codigo` nuevo si se prefiere separarlos)                 | RF-128 y RF-129, flujo alterno «Fallo en carga».                                                          |
| P3  | Orden descendente por `fecha_generacion` sobre todo el historial, no solo la página: ordenar en M05 (o en el puerto) antes de paginar, y documentar el criterio de desempate.                                                                                                                                                                                                 | Aditivo (misma forma; cambia el contenido de cada página)                                                    | RF-129: «presentar las alertas en orden cronológico».                                                     |
| P4  | (Opcional, a decidir) 204 solo cuando el participante no tiene alertas; con `offset >= total` y `total > 0`, 200 con `items: []`.                                                                                                                                                                                                                                             | Rompe (un cliente que trata 204 como «sin alertas» y 200 como «hay filas» tendría que aceptar `items` vacío) | Distinguir «sin alertas» de «página fuera de rango». Hoy el frontend lo resuelve volviendo a la página 1. |

No son diferencias: el 409 (el RF lo llama «mensaje interno» y el backend responde un texto genérico de cara al cliente), el 204 (sin cuerpo) y los dos 403 de solo lectura del RF (no existe ruta de escritura que los dispare).

## Cambios

### v1.0 · 2026-11-30 · Documentación del estado implementado (HU #342)

Primera versión: documenta los dos GET de `SeguimientoIndividualController` en `origin/develop` (`15ed6c5`). El contrato del líder en Taiga solo describe el 200 y el 204 de `…/alertas`; el backend responde además 400, 401, 403, 404, 409, 503 y 500, que se documentan aquí. Las diferencias con los RF quedan en la «Propuesta de cambios».

## Trazabilidad

- RF: RF-128 v1.0.0, RF-129 v1.0.0 (`requerimientos/M_08/`). Relacionados: RF-04 y HU-336 (permiso individual), RF-123 (auditoría), RF-147 (`ATENDIDA`), RF-122.
- HU: #342 (ST #344 frontend, ST #345 integración). Aclaraciones: A-020 (campo de texto del error), A-082 (estados; se registra en el PR del frontend).
- Código: `src/modules/administrativo/presentation/controllers/seguimiento-individual/seguimiento-individual.controller.ts`, `application/dto/seguimiento-individual/seguimiento-individual.dto-{request,response}.ts`, `application/exceptions/seguimiento-individual.exception.ts`, `application/use-cases/seguimiento-individual/`, `application/services/seguimiento-individual.service.ts`, `presentation/guards/permiso-individual.guard.ts`, `infrastructure/seguimiento/mock-seguimiento-individual.adapter.ts`.
- Pruebas: `consultar-seguimiento-individual.use-case.spec.ts` y `permiso-individual.guard.spec.ts` (unitarias). Sin e2e de estos dos endpoints: pendiente.
