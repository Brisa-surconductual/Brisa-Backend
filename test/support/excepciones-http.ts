import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
  UnprocessableEntityException,
  type INestApplication,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { ExcepcionDominio } from '../../src/shared/domain/exceptions';
import {
  ExcepcionesGlobalFilter,
  cuerpoErrorDominio,
} from '../../src/shared/presentation/filters/excepciones-global.filter';
import { estadoErrorHttp } from '../../src/shared/presentation/filters/estado-error-http';
import { serializarExcepcionAdministrativo } from '../../src/modules/administrativo/presentation/filters/contrato-excepciones';
import { serializarExcepcionChat } from '../../src/modules/chat/presentation/filters/contrato-excepciones';
import { serializarExcepcionGamificacion } from '../../src/modules/gamificacion/presentation/filters/contrato-excepciones';
import { serializarExcepcionCronograma } from '../../src/modules/cronograma/presentation/filters/contrato-excepciones';
import { serializarExcepcionUsuarios } from '../../src/modules/usuarios/presentation/filters/contrato-excepciones';

const contratos = [
  serializarExcepcionAdministrativo,
  serializarExcepcionChat,
  serializarExcepcionCronograma,
  serializarExcepcionGamificacion,
  serializarExcepcionUsuarios,
];

/** Instala la frontera global en aplicaciones de prueba que no importan AppModule. */
export function instalarFiltroGlobalDeBrisa(app: INestApplication): void {
  app.useGlobalFilters(
    new ExcepcionesGlobalFilter(app.get(HttpAdapterHost), contratos),
  );
}

/** Permite comprobar la representación HTTP de errores de aplicación en unitarias. */
export function comoHttpException(error: unknown): HttpException {
  if (error instanceof HttpException) return error;
  if (!(error instanceof ExcepcionDominio)) throw error;
  const cuerpo = cuerpoErrorDominio(error, contratos);
  const status = estadoErrorHttp(error);
  const clase = clasesHttp.get(status);
  const opciones = { cause: error.cause };
  const http = clase
    ? new clase(cuerpo, opciones)
    : new HttpException(cuerpo, status, opciones);
  return Object.assign(http, { codigo: error.codigo });
}

const clasesHttp = new Map<
  number,
  new (cuerpo: object, opciones: ErrorOptions) => HttpException
>([
  [400, BadRequestException],
  [401, UnauthorizedException],
  [403, ForbiddenException],
  [404, NotFoundException],
  [409, ConflictException],
  [422, UnprocessableEntityException],
  [500, InternalServerErrorException],
  [503, ServiceUnavailableException],
]);

export async function rechazoHttp<T>(operacion: Promise<T>): Promise<T> {
  return operacion.catch((error: unknown) => {
    throw comoHttpException(error);
  });
}

export function operacionHttp<T>(operacion: () => T): () => T {
  return () => {
    try {
      return operacion();
    } catch (error) {
      throw comoHttpException(error);
    }
  };
}
