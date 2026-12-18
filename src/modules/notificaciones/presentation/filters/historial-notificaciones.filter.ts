import { ArgumentsHost, Catch, type ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { ExcepcionDominio } from '../../../../shared/domain/exceptions';
import { estadoErrorHttp } from '../../../../shared/presentation/filters/estado-error-http';

/** Cuerpo `{ status, codigo, mensaje }` del historial; se aplica con `@UseFilters`. */
@Catch(ExcepcionDominio)
export class HistorialNotificacionesFilter implements ExceptionFilter<ExcepcionDominio> {
  catch(error: ExcepcionDominio, host: ArgumentsHost): void {
    const status = estadoErrorHttp(error);
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(status)
      .json({ status, codigo: error.codigo, mensaje: error.message });
  }
}
