# RF-124 — Gestión de cohortes

## Estado

APROBADA. Implementación en `feat/administrativo-gestion-cohortes-rf124`.

## Operación y acceso

| Método y ruta | Operación | Éxito |
| --- | --- | --- |
| `POST /admin/cohortes` | Crear una cohorte en `BORRADOR` | 201 |
| `PATCH /admin/cohortes/:id_cohorte` | Editar los datos, activar, inactivar o reactivar | 200 |
| `GET /admin/cohortes` | Listar las cohortes disponibles | 200 |
| `GET /admin/cohortes/:id_cohorte` | Consultar una cohorte | 200 |

Las escrituras requieren cookie de sesión, alcance `COMPLETA`, rol
`ADMINISTRATIVO` y el encabezado `X-CSRF-Token`.
Las lecturas requieren la misma sesión administrativa, con CSRF reservado
para escrituras.

## Solicitud

El alta requiere `nombre_cohorte` (1 a 150 caracteres tras recortar espacios),
`fecha_inicio_programa` y `fecha_fin_programa` (`YYYY-MM-DD`) e
`id_cronograma` (UUID). La fecha final puede coincidir con la inicial.

El PATCH admite esos mismos cuatro campos y `estado`. Debe incluir al menos
un campo. Conserva los valores omitidos y valida el período resultante. El
estado explícito solicita una transición. Para editar conservando el estado,
se omite ese campo.

## Respuesta

```json
{
  "id_cohorte": "uuid",
  "nombre_cohorte": "Cohorte noviembre",
  "fecha_inicio_programa": "2026-11-23",
  "fecha_fin_programa": "2026-12-23",
  "id_cronograma": "uuid",
  "estado": "BORRADOR",
  "fecha_actualizacion": "2026-11-23T14:00:00.000Z"
}
```

| HTTP | Caso |
| --- | --- |
| 400 | DTO o UUID inválidos, `COHORTE_SIN_CAMBIOS`, `FECHAS_COHORTE_INVALIDAS` |
| 401 / 403 | Sesión ausente o acceso denegado por alcance, rol o CSRF |
| 404 | `COHORTE_NO_ENCONTRADA` o `CRONOGRAMA_NO_ENCONTRADO` |
| 409 | `TRANSICION_COHORTE_INVALIDA` o `NOMBRE_COHORTE_DUPLICADO` |
| 422 | `CRONOGRAMA_NO_ACTIVO` |
| 500 | `ERROR_PERSISTENCIA_COHORTE` o `ERROR_REGISTRO_AUDITORIA` |

## Reglas y decisiones

- Las transiciones admitidas por el trigger vigente son `BORRADOR → ACTIVA`,
  `ACTIVA → INACTIVA` e `INACTIVA → ACTIVA`. Cualquier cambio de esa política
  requiere alinear el contrato y el trigger.
- Solicitar el estado actual devuelve 409. PostgreSQL también exige nombres
  únicos entre cohortes sin eliminación lógica, incluso si están inactivas.
- Crear, editar datos y pasar a `ACTIVA` requieren un cronograma activo.
  El puerto de Cronograma comprueba su estado dentro de la transacción y
  conserva el bloqueo del cronograma hasta confirmar. Una inactivación que
  solo cambia el estado no vuelve a validar el cronograma.
- El cambio y la auditoría `GESTION_COHORTE` se confirman en la misma
  transacción. El detalle distingue `CREAR`, `EDITAR`, `ACTIVAR` e
  `INACTIVAR`. La identidad del actor proviene de la sesión.
- El detalle devuelve los campos de la cohorte y `nombre_cronograma`. El
  listado devuelve un arreglo de ese mismo objeto ordenado por última
  actualización descendente e identificador descendente. Las consultas
  excluyen cohortes con eliminación lógica y auditan el `ACCESO_MODULO`. El
  selector reutiliza `GET /cronograma/obtener-cronogramas` de M04.

## Cambio 2026-12-05: cronograma por cohorte

Regla de la HU [«El cronograma se asocia a la cohorte»](CONTRATO_HU_CRONOGRAMA_POR_COHORTE.md): el cronograma de la cohorte es el que siguen sus participantes.

- **Un cronograma por cohorte vigente.** Un cronograma pertenece a lo sumo a una cohorte sin eliminación lógica, en cualquier estado. Al editar, la propia cohorte no cuenta como dueña. La eliminación lógica libera el cronograma.
- **El base no es asignable.** Un cronograma con `es_base` no puede ser el de una cohorte.
- **Duración.** El programa dura lo mismo que la plantilla del cronograma, de la primera a la última unidad: `fecha_fin_programa = fecha_inicio_programa + (max(fecha_fin) − min(fecha_inicio))`. Se valida al crear, y al editar solo si cambian las fechas o el cronograma.
- **Fecha de inicio.** Solo se puede mover mientras el programa no ha empezado (hora de Colombia). El cambio se propaga a los participantes `ACTIVO`.
- **Mensajes con nombres.** Los rechazos nombran el cronograma y la cohorte, y repiten esos datos en `detalles`:

| HTTP | `codigo` | Mensaje |
| --- | --- | --- |
| 409 | `CRONOGRAMA_YA_ASIGNADO_A_COHORTE` | El cronograma «X» ya pertenece a la cohorte «Y». |
| 422 | `CRONOGRAMA_BASE_NO_ASIGNABLE` | El cronograma «X» es el cronograma base de los estudiantes sin cohorte y no se puede asignar a una cohorte. |
| 422 | `CRONOGRAMA_NO_ACTIVO` | El cronograma «X» no está activo: … |
| 422 | `FECHAS_COHORTE_NO_COINCIDEN_CRONOGRAMA` | Las fechas no coinciden con el cronograma «X», que dura N días, de la primera a la última unidad (ambas incluidas): si el programa inicia el A, debe terminar el B. |
| 409 | `FECHA_INICIO_COHORTE_NO_EDITABLE` | La cohorte «Y» empezó el A: su fecha de inicio solo se podía cambiar antes de que empezara el programa. |

- **Respaldo en PostgreSQL.** Migración `20261205120000_cronograma_por_cohorte`: índice `uq_cohorte_cronograma_vigente` y triggers con los SQLSTATE `AD422` y `AD409`. `ERRORES_SQL` de `prisma-cohortes.repository.ts` traduce esos rechazos a los mismos códigos. Cuando dos altas compiten por el mismo cronograma, la segunda no pasa la validación previa y recibe el mensaje genérico del catálogo.
- **Selector de cronograma.** `GET /cronograma/obtener-cronogramas` indica en `esBase` y `cohorte` cuáles se pueden elegir.

## Trazabilidad

- RF-124, hoja «MO8- Administrativo». Dependencias RF-19, RF-122 y RF-123.
- Pruebas HTTP y PostgreSQL en `test/administrativo/cohortes-rf124.e2e-spec.ts`.
