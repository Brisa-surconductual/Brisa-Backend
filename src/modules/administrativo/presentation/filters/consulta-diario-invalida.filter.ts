import {
  type ArgumentsHost,
  BadRequestException,
  Catch,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';
import { ConsultaDiarioInvalidaException } from '../../application/exceptions/consulta-diario-invalida.exception';
import { serializarExcepcionAdministrativo } from './contrato-excepciones';

/**
 * RF-48: todo 400 de la consulta administrativa del diario (ruta, paginación,
 * filtros y estado fuera del catálogo) sale con el sobre del módulo
 * `{ status, codigo, mensaje }`. Solo se aplica con `@UseFilters` en ese
 * controlador; el `ValidationPipe` global no cambia.
 */
@Catch(BadRequestException)
export class ConsultaDiarioInvalidaFilter implements ExceptionFilter {
  catch(_excepcion: BadRequestException, host: ArgumentsHost): void {
    host
      .switchToHttp()
      .getResponse<Response>()
      .set('Cache-Control', 'no-store')
      .status(400)
      .json(
        serializarExcepcionAdministrativo(
          new ConsultaDiarioInvalidaException(),
        ),
      );
  }
}
