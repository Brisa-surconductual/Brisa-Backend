import {
  type ArgumentsHost,
  BadRequestException,
  Catch,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';
import { ConfiguracionException } from '../../application/exceptions/configuracion.exception';
import { estadoErrorHttp } from '../../../../shared/presentation/filters/estado-error-http';
import { serializarExcepcionAdministrativo } from './contrato-excepciones';

@Catch(ConfiguracionException, BadRequestException)
export class ActualizarUmbralFilter implements ExceptionFilter {
  catch(
    error: ConfiguracionException | BadRequestException,
    host: ArgumentsHost,
  ): void {
    const respuesta = host.switchToHttp().getResponse<Response>();
    if (error instanceof BadRequestException) {
      const status = error.getStatus();
      respuesta.status(status).json({
        status,
        codigo: 'VALOR_UMBRAL_INVALIDO',
        message:
          'El valor ingresado no es válido para este umbral. Verifique el rango permitido.',
      });
      return;
    }
    const status = estadoErrorHttp(error);
    const cuerpo = serializarExcepcionAdministrativo(error) as
      { mensaje?: string } | undefined;
    respuesta.status(status).json({
      status,
      codigo: error.codigo,
      message: cuerpo?.mensaje ?? error.message,
    });
  }
}
