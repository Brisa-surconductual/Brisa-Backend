import type { ExcepcionDominio } from '../../../../shared/domain/exceptions';
import {
  HTTP_POR_TIPO,
  estadoErrorHttp,
} from '../../../../shared/presentation/filters/estado-error-http';
import { ConsentimientoVigenteNoConfiguradoException } from '../../application/ports/consentimiento-vigente-no-configurado.exception';
import { PaseRegistroInvalidoException } from '../../application/exceptions/pase-registro-invalido.exception';
import { CorreoDuplicadoException } from '../../domain/exeption/correo-duplicado.exeption';
import { CredencialesInvalidasException } from '../../domain/exeption/credenciales-invalidas.exception';
import {
  CaptchaInvalidoException,
  CaptchaNoDisponibleException,
  CaptchaRequeridoException,
  DemasiadosIntentosException,
} from '../../domain/exeption/control-intentos-autenticacion.exception';

export function serializarExcepcionUsuarios(
  error: ExcepcionDominio,
): object | undefined {
  const cuerpo = { ...HTTP_POR_TIPO[error.tipo], message: error.message };
  if (error instanceof CredencialesInvalidasException) {
    return {
      message: cuerpo.message,
      error: cuerpo.error,
      statusCode: cuerpo.statusCode,
      captcha_requerido: error.captchaRequerido,
    };
  }
  if (error instanceof DemasiadosIntentosException) {
    return {
      ...cuerpo,
      codigo: error.codigo,
      reintentar_en_segundos: error.reintentarEnSegundos,
    };
  }
  if (
    error instanceof CaptchaRequeridoException ||
    error instanceof CaptchaInvalidoException ||
    error instanceof CaptchaNoDisponibleException ||
    error instanceof PaseRegistroInvalidoException ||
    error instanceof CorreoDuplicadoException
  ) {
    return { ...cuerpo, codigo: error.codigo };
  }
  if (!(error instanceof ConsentimientoVigenteNoConfiguradoException))
    return undefined;
  return {
    statusCode: estadoErrorHttp(error),
    message: 'Internal server error',
  };
}
