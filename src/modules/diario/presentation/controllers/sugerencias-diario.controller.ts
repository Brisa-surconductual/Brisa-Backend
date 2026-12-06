import {
  Body,
  ConflictException,
  Controller,
  Header,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import type { Response } from 'express';
import { Roles } from '../../../../shared/presentation/decorators/roles.decorator';
import { RolesGuard } from '../../../../shared/presentation/guards/role-guard';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import { CsrfSessionGuard } from '../../../usuarios/presentation/guards/csrf-session.guard';
import { SessionAuthSinActividadGuard } from '../../../usuarios/presentation/guards/session-auth-sin-actividad.guard';
import { SessionAuthGuard } from '../../../usuarios/presentation/guards/session-auth.guard';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import { EvaluarSugerenciasDiarioUseCase } from '../../application/use-cases/evaluar-sugerencias-diario.use-case';
import { ResponderSugerenciaDiarioUseCase } from '../../application/use-cases/responder-sugerencia-diario.use-case';
import { SugerenciaDiarioError } from '../../domain/results/sugerencia-diario';
import { leerOrigen, leerRespuesta } from '../http/sugerencias-diario.request';

@Controller('diario/sugerencias')
@Roles(Rol.ESTUDIANTE)
export class SugerenciasDiarioController {
  constructor(
    private readonly evaluarSugerencias: EvaluarSugerenciasDiarioUseCase,
    private readonly responderSugerencia: ResponderSugerenciaDiarioUseCase,
  ) {}

  @Post('evaluar')
  @UseGuards(SessionAuthSinActividadGuard, RolesGuard, CsrfSessionGuard)
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async evaluar(
    @Req() request: AuthenticatedSessionRequest,
    @Body() body: Record<string, unknown> | undefined,
    @Res({ passthrough: true }) respuesta: Response,
  ) {
    const nube = await this.evaluarSugerencias.execute(
      request.autenticacion.sesion.id_usuario,
      leerOrigen(body),
    );
    if (!nube) respuesta.status(204);
    return nube ?? undefined;
  }

  @Patch(':id_sugerencia')
  @UseGuards(SessionAuthGuard, RolesGuard, CsrfSessionGuard)
  @Header('Cache-Control', 'no-store')
  async responder(
    @Req() request: AuthenticatedSessionRequest,
    @Param('id_sugerencia') idSugerencia: string,
    @Body() body: Record<string, unknown> | undefined,
  ) {
    try {
      if (!isUUID(idSugerencia)) {
        throw new SugerenciaDiarioError('DIARIO_SUGERENCIA_NO_ENCONTRADA');
      }
      return await this.responderSugerencia.execute(
        request.autenticacion.sesion.id_usuario,
        idSugerencia,
        leerRespuesta(body),
      );
    } catch (error) {
      if (!(error instanceof SugerenciaDiarioError)) throw error;
      if (error.codigo === 'DIARIO_SUGERENCIA_NO_ENCONTRADA') {
        throw new NotFoundException({
          status: 404,
          codigo: error.codigo,
          mensaje: 'La sugerencia no existe.',
        });
      }
      throw new ConflictException({
        status: 409,
        codigo: error.codigo,
        mensaje: 'La sugerencia ya fue respondida o la selección no es válida.',
      });
    }
  }
}
