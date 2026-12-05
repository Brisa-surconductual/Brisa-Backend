# HU — El cronograma se asocia a la cohorte, no al participante

## Estado

IMPLEMENTADA en `feat/administrativo-cronograma-por-cohorte` (backend) y `feat/administracion-cronograma-por-cohorte` (frontend), sin PR todavía. Tareas de backend 1 y 2, de frontend 3 y 4, e integración. Recorrido de punta a punta contra el backend real verificado el 2026-12-05 (51 pasos; detalle en la sección 6 del SDD del frontend).

## Reglas de negocio

1. Una cohorte vigente (sin eliminación lógica) tiene un solo cronograma, y un cronograma pertenece a lo sumo a una cohorte vigente.
2. El cronograma base (`es_base`) no puede ser el cronograma de una cohorte.
3. Al quedar `ACTIVO` en una cohorte, el `cronogramas_usuario` del participante toma el cronograma y la `fecha_inicio_programa` de esa cohorte.
4. El estudiante sin cohorte conserva el cronograma base. Al retirarlo, vuelve al base con `fecha_inicio_usuario = now()`.
5. Se elimina la asignación manual de cronograma a un usuario.
6. Unidades, contenidos y recursos mantienen su modelo actual: la plantilla del cronograma es la misma; solo cambia quién la recorre.

## Operación y acceso

| Método y ruta | Cambio |
| --- | --- |
| `PATCH /cronograma/usuarios/:id_usuario/asignar-cronograma` | **Retirado.** Siempre responde 409 `ASIGNACION_POR_COHORTE` y no escribe nada |
| `POST /admin/cohortes`, `PATCH /admin/cohortes/:id_cohorte` | Validaciones nuevas con mensajes que nombran el cronograma y la cohorte (ver [RF-124](CONTRATO_RF124_GESTION_COHORTES.md#cambio-2026-12-05-cronograma-por-cohorte)) |
| `POST/DELETE` de participantes de cohorte | Sincronizan el cronograma del participante en la misma transacción (ver [RF-125](CONTRATO_RF125_PARTICIPANTES_COHORTE.md#cambio-2026-12-05-cronograma-por-cohorte)) |
| `GET /cronograma/obtener-cronogramas` | Agrega `cohorte`, `inicioPlantilla` y `finPlantilla` a cada elemento; `esBase` ya existía |

Acceso sin cambios: el PATCH retirado conserva sus guardas (`ADMINISTRATIVO` o `COORDINADOR_PSI`, sesión `COMPLETA`, CSRF), así que un cliente sin permisos sigue recibiendo 401/403 antes que el 409.

### PATCH retirado

```json
{
  "statusCode": 409,
  "codigo": "ASIGNACION_POR_COHORTE",
  "mensaje": "El cronograma de un estudiante ya no se asigna de forma individual: asígnelo a una cohorte desde la gestión de cohortes y el estudiante seguirá el cronograma de esa cohorte."
}
```

Se conserva la ruta para que un cliente anterior reciba un rechazo explícito y no un 404. El caso de uso, sus DTO, `CronogramaUsuario.asignarNuevoCronograma` y `CronogramaUsuarioRepository.actualizar` se eliminaron.

### Listado de cronogramas

Cada elemento conserva su forma camelCase (la del payload que ya consume el frontend) y agrega `cohorte` y el rango de su plantilla (`YYYY-MM-DD`, de la primera a la última unidad; `null` si no tiene unidades). El frontend usa el rango para avisar, antes de enviar, si el periodo de la cohorte no coincide:

```json
[
  {
    "idCronograma": "uuid",
    "nombreCronograma": "Programa 12 semanas",
    "estado": "ACTIVO",
    "esBase": false,
    "cohorte": { "idCohorte": "uuid", "nombreCohorte": "Cohorte 2027-I" },
    "inicioPlantilla": "2027-01-04",
    "finPlantilla": "2027-03-28",
    "fechaCreacion": "2026-12-01T00:00:00.000Z",
    "fechaActualizacion": "2026-12-01T00:00:00.000Z"
  }
]
```

| Situación | `esBase` | `cohorte` | ¿Se puede elegir para una cohorte? |
| --- | --- | --- | --- |
| Cronograma base | `true` | `null` | No |
| Pertenece a una cohorte vigente | `false` | objeto | Solo al editar esa misma cohorte |
| Libre | `false` | `null` | Sí, si está `ACTIVO` |

`cohorte` solo considera cohortes sin eliminación lógica, en cualquier estado (`BORRADOR`, `ACTIVA` o `INACTIVA`): todas reservan su cronograma.

## Errores

Cada rechazo lleva su `codigo` y un `mensaje` con los nombres concretos. Los datos van también en `detalles`, para que el cliente no tenga que analizar el texto.

| HTTP | `codigo` | Ejemplo de `mensaje` | `detalles` |
| --- | --- | --- | --- |
| 409 | `ASIGNACION_POR_COHORTE` | Ver arriba | — |
| 409 | `CRONOGRAMA_YA_ASIGNADO_A_COHORTE` | El cronograma «Programa 12 semanas» ya pertenece a la cohorte «Cohorte 2027-I». | `id_cronograma`, `nombre_cronograma`, `id_cohorte`, `nombre_cohorte` |
| 422 | `CRONOGRAMA_BASE_NO_ASIGNABLE` | El cronograma «Base Brisa» es el cronograma base de los estudiantes sin cohorte y no se puede asignar a una cohorte. | `id_cronograma`, `nombre_cronograma` |
| 422 | `CRONOGRAMA_NO_ACTIVO` | El cronograma «Programa 12 semanas» no está activo: la cohorte debe asociarse a un cronograma psicoeducativo activo. | `id_cronograma`, `nombre_cronograma` |
| 422 | `FECHAS_COHORTE_NO_COINCIDEN_CRONOGRAMA` | Las fechas no coinciden con el cronograma «Programa 12 semanas», que dura 85 días, de la primera a la última unidad (ambas incluidas): si el programa inicia el 2027-02-01, debe terminar el 2027-04-26. | `nombre_cronograma`, `duracion_dias`, `fecha_inicio_programa`, `fecha_fin_esperada` |
| 409 | `FECHA_INICIO_COHORTE_NO_EDITABLE` | La cohorte «Cohorte 2027-I» empezó el 2027-02-01: su fecha de inicio solo se podía cambiar antes de que empezara el programa. | `nombre_cohorte`, `fecha_inicio_programa` |
| 409 | `CRONOGRAMA_BASE_NO_DISPONIBLE` | No hay un cronograma base activo al que devolver al participante. (RF-125, al retirar) | — |

Si dos administradores compiten por el mismo cronograma, la validación previa no ve al otro. En ese caso el índice único de PostgreSQL rechaza la segunda escritura y la respuesta usa el mismo código con el mensaje genérico del catálogo, sin nombres.

## Configuración y validación

- **Duración.** `fecha_fin_programa − fecha_inicio_programa` debe ser igual a `max(unidades.fecha_fin) − min(unidades.fecha_inicio)` de la plantilla, en días calendario. Desde el 2026-12-05 `fecha_fin` de la unidad y `fecha_fin_programa` son ambos el último día (inclusivo), así que la regla no cambia (ver [unidades continuas](CONTRATO_HU_UNIDADES_TEMPORALES_CONTINUAS.md)). Se valida al crear, y al editar solo si cambian `fecha_inicio_programa`, `fecha_fin_programa` o `id_cronograma`: las cohortes anteriores a la regla conservan sus fechas mientras no se toquen. Un cronograma sin unidades no se puede activar, así que en la práctica siempre hay plantilla. Si no la hay, la regla no aplica.
- **Fecha de inicio.** Solo se puede cambiar si el programa aún no empieza (`fecha_inicio_programa > hoy` en hora de Colombia). Mientras se puede, el cambio se propaga a `fecha_inicio_usuario` de los participantes `ACTIVO`.
- **Orden de las validaciones** del cronograma: no existe (404) → es el base (422) → no está activo (422) → pertenece a otra cohorte (409) → duración (422).
- **Defensa en la base de datos.** Migración `20261205120000_cronograma_por_cohorte`:
  - índice único parcial `uq_cohorte_cronograma_vigente`;
  - triggers que impiden usar el base y marcar como base un cronograma con cohorte;
  - trigger que rechaza mover la fecha de inicio de un programa ya empezado;
  - `fn_alinear_cronograma_participante`, la única regla de sincronización, usada por los triggers de membresía y de cohorte;
  - pre-chequeo que aborta con los nombres de las cohortes en conflicto, y backfill.
- **Pausas.** Al alinear al participante pasan a `ANULADA` las pausas administrativas que terminan después del nuevo inicio, en dos casos: todas ellas si cambia el cronograma, y solo las que empezaron antes del nuevo inicio si cambia únicamente la fecha. Una pausa ya cumplida no se toca.
- **Caminos de escritura (CA-B2-1).** `cronogramas_usuario` solo se escribe en dos lugares: la inicialización al registrarse, que crea la fila con el base si no existe, y los triggers de membresía y de cohorte. No queda ningún endpoint que la actualice.

## Trazabilidad

- HU «El cronograma se asocia a la cohorte, no al participante», tareas de backend 1 (sincronización) y 2 (deprecación, validaciones y listado). Criterios CA-B1-1..4 y CA-B2-1..3.
- Módulos M-4 Cronograma y M-8 Administrativo:
  - M-8 lee el cronograma con `CronogramaPort.obtenerParaAsociar` (nombre, estado, `es_base` y rango de la plantilla, con `FOR SHARE`).
  - M-4 lee la cohorte de cada cronograma con `CohortesDeCronogramaPort.obtenerPorCronogramas`.
- Contratos afectados: [RF-124](CONTRATO_RF124_GESTION_COHORTES.md), [RF-125](CONTRATO_RF125_PARTICIPANTES_COHORTE.md) y [RF-24](CONTRATO_RF24_RITMO_CRONOGRAMA.md); este último no cambia, porque el ritmo sigue leyendo `cronogramas_usuario`.
- Pruebas:
  - `src/modules/administrativo/application/use-cases/gestionar-cohortes.use-case.spec.ts`
  - `src/modules/administrativo/domain/entities/cohorte/cohorte.entity.spec.ts`
  - `src/modules/cronograma/application/use-cases/cronograma/obtener-cronogramas.use-case.spec.ts`
  - `test/cronograma/cronograma.e2e-spec.ts` (409 del PATCH retirado)
  - `test/administrativo/cohortes-rf124.e2e-spec.ts`
  - `test/administrativo/participantes-cohorte-rf125.e2e-spec.ts`
