# HU — Unidades temporales continuas, sin días libres

## Estado

IMPLEMENTADA en `feat/cronograma-unidades-continuas` (backend y frontend), sin PR todavía.

## Problema

El cálculo de la ubicación (`fn_ubicacion_temporal_usuario`) trataba cada unidad como `[fecha_inicio, fecha_fin)`: el día de fin no pertenecía a la unidad. La creación y edición de unidades ya rechazaban que la siguiente empezara ese mismo día. Así, en cada cambio de unidad el estudiante pasaba **un día sin unidad vigente** y sin contenido. Además, nada impedía dejar más días libres entre unidades.

## Reglas de negocio

1. **`fecha_fin` es el último día de la unidad (inclusivo).** Una unidad del 4 al 10 cubre 7 días: termina al acabar el día 10.
2. **Sin días libres.** Cada unidad empieza el día siguiente a la `fecha_fin` de la anterior. Si la Semana 1 termina el 12, la Semana 2 empieza el 13.
3. **Cuándo se exige.** Al activar el cronograma, y al editar o borrar unidades de un cronograma `ACTIVO`. Mientras el cronograma es un borrador (`INACTIVO`) se puede armar por partes, con huecos temporales.
4. **Fin del programa.** El programa termina al acabar el último día de la última unidad: duración = `max(fecha_fin) − min(fecha_inicio) + 1` días.
5. **Contenidos.** La disponibilidad de un contenido puede llegar hasta la medianoche siguiente a la `fecha_fin` de su unidad (el final de su último día).

La regla de duración de la cohorte (RF-124) **no cambia**: `fecha_fin_programa − fecha_inicio_programa` sigue siendo igual a `max(fecha_fin) − min(fecha_inicio)`, porque ambos fines son ahora el último día. Solo cambia el número de días que muestra el mensaje de `FECHAS_COHORTE_NO_COINCIDEN_CRONOGRAMA` (y `detalles.duracion_dias`): cuenta los dos extremos, así que una plantilla del 4 al 17 dura 14 días.

## Operación

| Operación | Cambio |
| --- | --- |
| `POST /cronograma/:id_cronograma/activar` | Rechaza 422 `UNIDADES_TEMPORALES_NO_CONTINUAS` si hay días libres entre unidades. Una unidad que empieza el mismo día en que termina la anterior se rechaza como solape (409, como antes) |
| Editar unidad (cronograma `ACTIVO`) | Si cambian las fechas, rechaza 422 si el conjunto resultante deja días libres o compartidos |
| Borrar unidad (cronograma `ACTIVO`) | Rechaza 422 el borrado de una unidad intermedia. Borrar la primera o la última no deja huecos entre las demás |
| Asociar contenido / editar disponibilidad | El fin admitido llega a la medianoche siguiente a la `fecha_fin` de la unidad |
| Ubicación, contenido vigente, información temporal y habilitación del chat (RF-21..RF-24) | La unidad vigente incluye su último día; `cronograma_finalizado` llega un día después que antes |
| Pausas (RF-22B) | El fin del programa del participante (`fecha_fin_usuario`) es un día después que antes |

### Error

```json
{
  "statusCode": 422,
  "error": "Unprocessable Entity",
  "codigo": "UNIDADES_TEMPORALES_NO_CONTINUAS",
  "message": "Entre «Semana 1» (termina el 2027-01-12) y «Semana 2» (empieza el 2027-01-16) quedan 3 días sin unidad. Cada unidad debe empezar el día siguiente a la fecha de fin de la anterior."
}
```

Si dos unidades se cruzan, el mensaje dice «se comparten N días». El texto va en `message`, como el resto de errores del módulo de cronograma, para que el frontend lo muestre tal cual.

## Configuración

- **Migración** `20261205140000_unidades_temporales_fin_inclusivo`: `CREATE OR REPLACE` de `fn_ubicacion_temporal_usuario` (límite `fecha_fin + 1` y fin del programa) y de `fn_pausa_validar_rango`. Conserva permisos y comentarios. No cambia tablas, columnas ni datos.
- **Datos existentes.** Los cronogramas creados con la validación anterior siguen el patrón «termina el 10, empieza el 11»: con la nueva regla quedan continuos sin migrar datos, y recuperan el día que antes se perdía. Un cronograma activo con huecos de más de un día sigue funcionando: la regla solo actúa al activar o al editar.
- **Regla única.** `buscarRupturaContinuidad` (`domain/policies/continuidad-unidades-temporales.policy.ts`) la usan la activación, la edición y el borrado. El frontend aplica la misma regla en `utils/temporalUnitContinuity.js`.

## Cambios

### 2026-12-10 · Las unidades empiezan desde la activación

Una unidad no puede empezar antes de la `fecha_activacion` de su cronograma; empezar ese mismo día sí se admite. Se exige al **crear** una unidad y al **editar** sus fechas (cambiar solo el nombre no se valida). Con el cronograma `INACTIVO` se usa la fecha planeada; ya `ACTIVO`, el día real de activación en hora de Colombia. Activar no revisa las unidades que ya existían.

| Operación | Cambio |
| --- | --- |
| Crear o editar unidad | 422 `UNIDAD_ANTES_DE_ACTIVACION`; el `message` nombra las dos fechas |
| `GET /cronograma/obtener-cronogramas` | Aditivo: `fechaActivacion` (`YYYY-MM-DD` o `null`) |

Sin migración. Regla: `domain/policies/inicio-unidad-desde-activacion.policy.ts`.

## Trazabilidad

- RF-09 a RF-20 (unidades temporales y activación), RF-21, RF-22, RF-22B, RF-23 y RF-24.
- Pruebas:
  - `src/modules/cronograma/domain/policies/continuidad-unidades-temporales.policy.spec.ts`
  - `src/modules/cronograma/application/service/validad-consistencia-global-cronograma.service.spec.ts`
  - `src/modules/cronograma/application/use-cases/unidad-temporal/unidades-continuas-cronograma-activo.spec.ts`
  - `src/modules/cronograma/domain/policies/rango-cronograma-usuario.policy.spec.ts`
