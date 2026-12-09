import { ArgumentsHost, Catch, type ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { estadoErrorHttp } from '../../../../shared/presentation/filters/estado-error-http';
import { SugerenciaDiarioError } from '../../domain/results/sugerencia-diario';

@Catch(SugerenciaDiarioError)
export class SugerenciaDiarioFilter implements ExceptionFilter<SugerenciaDiarioError> {
  catch(error: SugerenciaDiarioError, host: ArgumentsHost): void {
    const status = estadoErrorHttp(error);
    const mensaje =
      error.tipo === 'NO_ENCONTRADO'
        ? 'La sugerencia no existe.'
        : 'La sugerencia ya fue respondida o la selección no es válida.';
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(status)
      .json({ status, codigo: error.codigo, mensaje });
  }
}
