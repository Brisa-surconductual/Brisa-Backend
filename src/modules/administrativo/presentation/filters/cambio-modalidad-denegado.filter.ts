import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  ForbiddenException,
} from '@nestjs/common';
import type { Response } from 'express';
import { CsrfTokenInvalidoException } from '../../../usuarios/domain/exeption/csrf-token-invalido.exception';

/**
 * RF-04: los 403 del PUT de la modalidad llevan `codigo` para que el cliente no
 * los distinga por el texto. Conserva `statusCode`, `error` y `message`.
 */
@Catch(ForbiddenException, CsrfTokenInvalidoException)
export class CambioModalidadDenegadoFilter implements ExceptionFilter {
  catch(
    excepcion: ForbiddenException | CsrfTokenInvalidoException,
    host: ArgumentsHost,
  ): void {
    const porCsrf = excepcion instanceof CsrfTokenInvalidoException;
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(403)
      .json({
        status: 403,
        codigo: porCsrf ? excepcion.codigo : 'SIN_PERMISO_CAMBIAR_MODALIDAD',
        mensaje: porCsrf
          ? excepcion.message
          : 'Solo la coordinación de psicología puede cambiar la modalidad.',
        statusCode: 403,
        error: 'Forbidden',
        message: excepcion.message,
      });
  }
}
