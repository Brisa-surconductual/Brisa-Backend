import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  ForbiddenException,
} from '@nestjs/common';
import type { Response } from 'express';
import { AlcanceSesionInsuficienteException } from '../../usuarios/domain/exeption/alcance-sesion-insuficiente.exception';
import { SesionNoActivaException } from '../../usuarios/domain/exeption/sesion-no-activa.exception';

@Catch(
  SesionNoActivaException,
  ForbiddenException,
  AlcanceSesionInsuficienteException,
)
export class RachaFilter implements ExceptionFilter {
  catch(error: Error, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    if (error instanceof SesionNoActivaException) {
      response.status(401).json({
        status: 401,
        codigo: 'NO_AUTENTICADO',
        mensaje: 'Inicia sesión para consultar tu racha.',
      });
    } else {
      response.status(403).json({
        status: 403,
        codigo: 'ROL_NO_PERMITIDO',
        mensaje: 'Esta consulta requiere una sesión completa de estudiante.',
      });
    }
  }
}
