# RF-123 — Bitácora de auditoría administrativa

El SSD define la arquitectura y el Excel «Especificacion Requerimientos (1)» contiene RF-123 en la hoja «MO8- Administrativo», filas 30 a 56. La consulta posterior que menciona el RF se implementa mediante `GET /administrativo/auditoria`.

## Consulta HTTP

Requiere cookie de una sesión activa, alcance `COMPLETA` y rol `ADMINISTRATIVO` o `COORDINADOR_PSI`. Responde con `{ data, meta: { hay_mas, siguiente_cursor } }`. `limite` acepta valores de 1 a 100 y por defecto es 20. `antes_de` acepta el UUID de `siguiente_cursor`. El orden es descendente por marca temporal e identificador. Una consulta registra su propio acceso después de seleccionar las filas, dentro de la misma transacción.

Cada entrada de `data` incluye `id_auditoria`, `accion`, `recurso_afectado`, `id_recurso`, `direccion_ip`, `marca_temporal`, `estado_accion` y `actor` (ver «Cambio: actor visible»). La sesión se persiste solo para trazabilidad interna. La IP se obtiene de Express con la configuración existente de `TRUST_PROXY`. En un intento sin identidad válida se conservan los campos disponibles. La respuesta prohíbe la caché. El adaptador del frontend puede mapear `accion` a `action` y seguir mostrando únicamente los campos aprobados para su vista.

## Cambio: actor visible

Cada entrada agrega `actor`, un campo aditivo, para saber quién realizó la acción:

```json
"actor": { "rol": "COORDINADOR_PSI", "correo_electronico": "c@usco.edu.co" }
```

| Actor de la fila | `actor` |
| --- | --- |
| `ADMINISTRATIVO` o `COORDINADOR_PSI` | `{ rol, correo_electronico }` |
| `ESTUDIANTE` | `{ rol: "ESTUDIANTE", codigo_participante }` |
| Sin identidad (`id_usuario_administrativo` nulo) o usuario que ya no existe | `null` |

- **Forma según el rol:** el personal no es participante y no tiene seudónimo, así que su actor no lleva `codigo_participante`. Del estudiante solo se expone su seudónimo `P-XXXXXXXX`: su actor no lleva `correo_electronico`, sin importar quién consulte. La regla está en `actorBitacora` (`domain/results/entrada-bitacora.ts`).
- **Seudónimo:** se lee con un `LEFT JOIN` a `administrativo.seudonimos_participante`, en la misma consulta del listado. No se usa `fn_obtener_codigo_participante` porque crearía el seudónimo y una consulta no escribe. Si el estudiante no tiene seudónimo, `codigo_participante` es `null`.
- **Usuario inexistente:** si la fila conserva un `id_usuario_administrativo` cuyo usuario ya no está en `usuario.usuarios`, el actor sale `null`, igual que un intento sin identidad.
- `rol` es el valor del enum del backend; las etiquetas visibles («Administrativo», «Coordinación de psicología») las pone el frontend.
- No cambian el paginado, el orden, los demás campos, los códigos de error ni el registro de la propia consulta.

## Cambio: acciones de todos los módulos

La bitácora ya no registra solo lo que audita M-8. `AuditoriaGeneralInterceptor` (`presentation/interceptors/`), registrado como `APP_INTERCEPTOR`, deja en la bitácora toda escritura con sesión de cualquier módulo: cronograma, chat, usuarios, etc.

| Método | `accion` |
| --- | --- |
| `POST` | `REGISTRO` |
| `PUT` o `PATCH` | `MODIFICACION` |
| `DELETE` | `ELIMINACION` |

- `recurso_afectado` es la **plantilla** de la ruta, por ejemplo `/cronograma/cronogramas/:id_cronograma`, recortada a 100 caracteres. `id_recurso` es el primer parámetro de la ruta que sea UUID. `detalle` lleva `{ metodo, uri }` con la misma plantilla.
- `estado_accion`: `EXITOSA` si el handler termina bien; `DENEGADA` si lanza 401 o 403; `FALLIDA` en cualquier otro error. La respuesta y el error original no cambian.
- **Privacidad:** nunca se guardan el cuerpo ni la cadena de consulta. Las respuestas del estudiante en el chat quedan solo como metadatos, y el estudiante aparece con su seudónimo («Cambio: actor visible»).
- **No se registra:**
  - las peticiones sin sesión (`request.autenticacion` ausente): inicio de sesión, registro, recuperación de contraseña;
  - las lecturas (`GET`);
  - lo que lleva `@SinAuditoriaGeneral()` (`shared/presentation/decorators`). Eso incluye los controladores de M-8 que ya auditan con detalle en sus casos de uso (cohortes, participantes de cohorte, permisos individuales, configuración de umbrales y de notificaciones, gestión de alertas, contenido narrativo y mensajes de notificación), el latido `POST /usuarios/sesion/actividad` y la telemetría `POST /chat/errores-cliente`.
- Un rechazo de una guarda (401/403 antes del handler) no pasa por el interceptor. Los intentos que M-8 ya registra siguen igual.
- El registro usa `AuditoriaService.registrarDiferido`: encola en Redis o inserta directo, y nunca bloquea ni hace fallar la petición.
- Migración `20261201120000_bitacora_acciones_generales`: agrega `REGISTRO`, `MODIFICACION` y `ELIMINACION` a `administrativo.accion_admin_enum`.

| HTTP | Condición                                                                                            |
| ---- | ---------------------------------------------------------------------------------------------------- |
| 200  | Consulta completada y auditada                                                                       |
| 400  | Parámetros de listado inválidos                                                                      |
| 401  | Sesión no autenticada                                                                                |
| 403  | Rol o alcance insuficiente (`ACCESO_DENEGADO`)                                                       |
| 500  | Fallo en la consulta o registro. Un fallo al registrar devuelve `ERROR_REGISTRO_AUDITORIA` sin datos |

## Integración de acciones

`AuditoriaService.registrar(ctx, evento, { modo: 'SINCRONO', tx })` escribe en la transacción de Prisma que recibe. `AuditoriaService.ejecutar` ejecuta una operación y su registro exitoso en una sola transacción. Si falla, revierte y registra `FALLIDA` en otra transacción cuando PostgreSQL está disponible. Esta operación se usa para la bitácora y queda disponible para consultas de participantes, exportaciones y cambios de umbrales de M08. El endpoint que exporte debe entregar sus datos o iniciar la descarga después de que `ejecutar` confirme la transacción.

Para el modo `DIFERIDO`, el servicio preasigna `id_auditoria`, que se usa como identificador de trabajo de `auditoria-diferida` y como clave primaria de la fila. PostgreSQL conserva una única fila incluso si el trabajo se procesa de nuevo. BullMQ realiza el intento inicial y hasta cinco reintentos con backoff exponencial de un segundo inicial. El modo diferido requiere `AUDITORIA_REDIS_URL`.

La implementación reutiliza la tabla `administrativo.bitacora_auditoria`. La migración aplica el bloqueo existente a la sentencia completa de `UPDATE` o `DELETE`, incluso si el filtro no encuentra filas. La protección de `TRUNCATE` ya existe.
