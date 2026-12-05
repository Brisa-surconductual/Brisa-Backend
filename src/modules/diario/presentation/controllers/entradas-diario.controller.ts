import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Logger,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../../../../shared/presentation/decorators/roles.decorator';
import { RolesGuard } from '../../../../shared/presentation/guards/role-guard';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import { SessionAuthGuard } from '../../../usuarios/presentation/guards/session-auth.guard';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import { ListarHistorialDiarioUseCase } from '../../application/use-cases/listar-historial-diario.use-case';
import { ConsultaHistorialInvalidaError } from '../../domain/exceptions/consulta-historial-invalida.error';
import { AuditoriaDiarioRepository } from '../../domain/repositories/auditoria-diario.repository';
import type { HistorialDiario } from '../../domain/results/historial-diario';
import { leerConsultaHistorial } from '../http/historial-diario.query';

@Controller('diario/entradas')
@UseGuards(SessionAuthGuard, RolesGuard)
@Roles(Rol.ESTUDIANTE)
export class EntradasDiarioController {
  private readonly logger = new Logger(EntradasDiarioController.name);

  constructor(
    private readonly listarHistorial: ListarHistorialDiarioUseCase,
    private readonly auditoria: AuditoriaDiarioRepository,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async listar(
    @Req() request: AuthenticatedSessionRequest,
    @Query() query: Record<string, unknown>,
  ): Promise<HistorialDiario> {
    const idUsuario = request.autenticacion.sesion.id_usuario;
    const intento = query.id_usuario;
    if (
      intento !== undefined &&
      (typeof intento !== 'string' ||
        intento.toLowerCase() !== idUsuario.toLowerCase())
    ) {
      await this.auditoria.registrarIntentoAccesoAjeno(idUsuario).catch(() => {
        this.logger.error(
          `No se pudo auditar el acceso denegado al historial del diario. Actor: ${idUsuario}`,
        );
      });
      throw new ForbiddenException({
        status: 403,
        codigo: 'DIARIO_ACCESO_NO_PERMITIDO',
        mensaje:
          'No tienes permiso para consultar el historial de otro usuario.',
      });
    }

    try {
      return await this.listarHistorial.execute(
        idUsuario,
        leerConsultaHistorial(query),
      );
    } catch (error) {
      if (error instanceof ConsultaHistorialInvalidaError) {
        throw new BadRequestException({
          status: 400,
          codigo: 'DIARIO_CONSULTA_INVALIDA',
          mensaje: error.message,
        });
      }
      throw error;
    }
  }
}
