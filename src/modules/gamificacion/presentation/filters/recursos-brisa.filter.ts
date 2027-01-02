import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  PayloadTooLargeException,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  ErrorRecurso,
  errorPeso,
} from '../../domain/policies/recursos-brisa.policy';

@Catch(ErrorRecurso, PayloadTooLargeException)
export class RecursosBrisaFilter implements ExceptionFilter {
  catch(error: ErrorRecurso | PayloadTooLargeException, host: ArgumentsHost) {
    const fallo =
      error instanceof PayloadTooLargeException ? errorPeso() : error;
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(fallo.estado)
      .json({ statusCode: fallo.estado, message: fallo.message });
  }
}
