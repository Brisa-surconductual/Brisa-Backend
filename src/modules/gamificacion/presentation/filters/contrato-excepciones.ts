import type { ExcepcionDominio } from '../../../../shared/domain/exceptions';
import { HTTP_POR_TIPO } from '../../../../shared/presentation/filters/estado-error-http';
import { RecursoNarrativoAjenoException } from '../../application/exceptions/recurso-narrativo-ajeno.exception';
import { GamificacionNoDisponibleException } from '../../domain/repositories/gamificacion-no-disponible.exception';

/** Cuerpo `{ statusCode, message }` del contrato de HU-01 de M-06. */
export function serializarExcepcionGamificacion(
  error: ExcepcionDominio,
): object | undefined {
  if (
    !(error instanceof RecursoNarrativoAjenoException) &&
    !(error instanceof GamificacionNoDisponibleException)
  ) {
    return undefined;
  }
  return {
    statusCode: HTTP_POR_TIPO[error.tipo].statusCode,
    message: error.message,
  };
}
