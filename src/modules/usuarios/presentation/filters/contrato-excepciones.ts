import type { ExcepcionDominio } from '../../../../shared/domain/exceptions';
import { estadoErrorHttp } from '../../../../shared/presentation/filters/estado-error-http';
import { ConsentimientoVigenteNoConfiguradoException } from '../../application/ports/consentimiento-vigente-no-configurado.exception';

export function serializarExcepcionUsuarios(
  error: ExcepcionDominio,
): object | undefined {
  if (!(error instanceof ConsentimientoVigenteNoConfiguradoException))
    return undefined;
  return {
    statusCode: estadoErrorHttp(error),
    message: 'Internal server error',
  };
}
