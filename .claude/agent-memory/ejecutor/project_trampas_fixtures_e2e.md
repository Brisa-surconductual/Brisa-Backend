---
name: trampas-fixtures-e2e
description: Trampas al sembrar datos en las e2e del backend que hacen fallar pruebas sin que haya defecto en producción
metadata:
  type: project
---

Antes de atribuir un fallo e2e a producción, revisar la siembra (visto el 2026-12-29):

- `usuario.consentimientos` admite un solo vigente (un trigger invalida los anteriores). Si un fixture crea uno por usuario, a los primeros el Diario les niega el acceso y la adherencia queda NO_CALCULADA.
- Los dobles de `SesionesProgramadasPort` deben incluir `inicio_instante` y `fin_instante`; sin ellos ninguna unidad se considera iniciada y no hay error, solo faltan indicadores. Jest con ts-jest no lo delató.
- Un `not.toHaveBeenCalled()` sobre un método del puerto que el caso de uso ya no usa pasa en vacío: al cambiar el puerto, revisar esas aserciones.

**Why:** tres casos parecían sin explicación y eran del fixture.
**How to apply:** al escribir o reparar e2e con base desechable o repositorios simulados.
