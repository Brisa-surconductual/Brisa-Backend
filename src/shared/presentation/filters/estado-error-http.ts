import { HttpException } from '@nestjs/common';
import {
  ExcepcionDominio,
  type TipoErrorDominio,
} from '../../domain/exceptions';

export const HTTP_POR_TIPO = {
  SOLICITUD_INVALIDA: { statusCode: 400, error: 'Bad Request' },
  NO_AUTENTICADO: { statusCode: 401, error: 'Unauthorized' },
  PROHIBIDO: { statusCode: 403, error: 'Forbidden' },
  NO_ENCONTRADO: { statusCode: 404, error: 'Not Found' },
  CONFLICTO: { statusCode: 409, error: 'Conflict' },
  NO_PROCESABLE: { statusCode: 422, error: 'Unprocessable Entity' },
  LIMITE_EXCEDIDO: { statusCode: 429, error: 'Too Many Requests' },
  FALLO_INTERNO: { statusCode: 500, error: 'Internal Server Error' },
  NO_DISPONIBLE: { statusCode: 503, error: 'Service Unavailable' },
} satisfies Record<TipoErrorDominio, { statusCode: number; error: string }>;

export function estadoErrorHttp(error: unknown): number {
  if (error instanceof ExcepcionDominio)
    return HTTP_POR_TIPO[error.tipo].statusCode;
  if (error instanceof HttpException) return error.getStatus();
  return 500;
}
