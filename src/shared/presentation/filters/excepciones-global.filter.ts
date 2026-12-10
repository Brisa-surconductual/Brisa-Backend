import {
  ArgumentsHost,
  Catch,
  HttpException,
  Inject,
  Logger,
} from '@nestjs/common';
import { BaseExceptionFilter, HttpAdapterHost } from '@nestjs/core';
import type { Request } from 'express';
import { ExcepcionDominio } from '../../domain/exceptions';
import { HTTP_POR_TIPO } from './estado-error-http';

export type ContratoExcepcion = (error: ExcepcionDominio) => object | undefined;
export const CONTRATOS_EXCEPCIONES = Symbol('CONTRATOS_EXCEPCIONES');

export function cuerpoErrorDominio(
  exception: ExcepcionDominio,
  contratos: readonly ContratoExcepcion[],
): object {
  for (const contrato of contratos) {
    const respuesta = contrato(exception);
    if (respuesta !== undefined) return respuesta;
  }
  const { statusCode, error } = HTTP_POR_TIPO[exception.tipo];
  return HttpException.createBody(exception.message, error, statusCode);
}

@Catch()
export class ExcepcionesGlobalFilter extends BaseExceptionFilter {
  private readonly logger = new Logger(ExcepcionesGlobalFilter.name);

  constructor(
    private readonly adaptador: HttpAdapterHost,
    @Inject(CONTRATOS_EXCEPCIONES)
    private readonly contratos: readonly ContratoExcepcion[],
  ) {
    super(adaptador.httpAdapter);
  }

  override catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') throw exception;
    if (exception instanceof HttpException || this.isHttpError(exception)) {
      super.catch(exception, host);
      return;
    }

    const http = host.switchToHttp();
    const respuesta = http.getResponse<import('express').Response>();
    const adaptador = this.adaptador.httpAdapter;

    if (exception instanceof ExcepcionDominio) {
      if (!adaptador.isHeadersSent(respuesta)) {
        adaptador.reply(
          respuesta,
          cuerpoErrorDominio(exception, this.contratos),
          HTTP_POR_TIPO[exception.tipo].statusCode,
        );
      } else {
        adaptador.end(respuesta);
      }
      return;
    }

    const requestId = http.getRequest<Request>().header('X-Request-Id');
    this.logger.error(
      { mensaje: 'Error no controlado al procesar la solicitud.', requestId },
      exception instanceof Error ? exception.stack : undefined,
    );
    if (!adaptador.isHeadersSent(respuesta)) {
      adaptador.reply(
        respuesta,
        { statusCode: 500, message: 'Internal server error' },
        500,
      );
    } else {
      adaptador.end(respuesta);
    }
  }
}
