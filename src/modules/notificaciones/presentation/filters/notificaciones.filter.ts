import { ArgumentsHost, Catch, type ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { estadoErrorHttp } from '../../../../shared/presentation/filters/estado-error-http';
import { NotificacionesError } from '../../domain/push.types';

@Catch(NotificacionesError)
export class NotificacionesFilter implements ExceptionFilter<NotificacionesError> {
  catch(error: NotificacionesError, host: ArgumentsHost): void {
    const status = estadoErrorHttp(error);
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(status)
      .json({ status, codigo: error.codigo, mensaje: error.message });
  }
}
