import {
  type ArgumentsHost,
  BadRequestException,
  Catch,
  type ExceptionFilter,
  ForbiddenException,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { AlcanceSesionInsuficienteException } from '../../../usuarios/domain/exeption/alcance-sesion-insuficiente.exception';
import { SesionNoActivaException } from '../../../usuarios/domain/exeption/sesion-no-activa.exception';

/** Contrato de errores de `GET /seguimiento/me/historico` (RF-76). */
@Catch()
export class HistoricoFilter implements ExceptionFilter {
  private readonly logger = new Logger(HistoricoFilter.name);

  catch(error: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const responder = (status: number, codigo: string, mensaje: string) =>
      response.status(status).json({ status, codigo, mensaje });

    if (error instanceof SesionNoActivaException) {
      responder(
        401,
        'NO_AUTENTICADO',
        'Debe iniciar sesión para consultar sus métricas.',
      );
    } else if (
      error instanceof ForbiddenException ||
      error instanceof AlcanceSesionInsuficienteException
    ) {
      responder(
        403,
        'ROL_NO_PERMITIDO',
        'Esta consulta requiere una sesión completa de estudiante.',
      );
    } else if (error instanceof BadRequestException) {
      const { message } = error.getResponse() as { message?: unknown };
      const indicador =
        Array.isArray(message) && message.includes('INDICADOR_NO_VALIDO');
      responder(
        400,
        indicador ? 'INDICADOR_NO_VALIDO' : 'PARAMETRO_INVALIDO',
        indicador
          ? 'El indicador solicitado no es válido.'
          : 'Los parámetros de la consulta no son válidos.',
      );
    } else if (error instanceof HttpException) {
      response.status(error.getStatus()).json(error.getResponse());
    } else {
      this.logger.error(
        'Fallo al consultar el histórico',
        error instanceof Error ? error.stack : String(error),
      );
      responder(
        500,
        'ERROR_CONSULTA_HISTORICO',
        'No fue posible consultar las métricas históricas del usuario.',
      );
    }
  }
}
