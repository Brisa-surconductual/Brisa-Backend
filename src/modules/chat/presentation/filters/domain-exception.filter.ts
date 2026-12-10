import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { HTTP_POR_TIPO } from '../../../../shared/presentation/filters/estado-error-http';
import { DomainException } from '../../domain/exceptions/domain.exception';
import { serializarExcepcionChat } from './contrato-excepciones';

export { HTTP_POR_TIPO as HTTP_ERRORES_DOMINIO };

@Catch(DomainException)
export class DomainExceptionFilter implements ExceptionFilter {
  catch(exception: DomainException, host: ArgumentsHost): void {
    const { statusCode } = HTTP_POR_TIPO[exception.tipo];

    host
      .switchToHttp()
      .getResponse<Response>()
      .status(statusCode)
      .json(serializarExcepcionChat(exception));
  }
}
