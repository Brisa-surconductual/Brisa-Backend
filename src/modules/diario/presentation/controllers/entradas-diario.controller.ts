import {
  Controller,
  Get,
  Header,
  Logger,
  Query,
  Req,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../../../../shared/presentation/decorators/roles.decorator';
import { RolesGuard } from '../../../../shared/presentation/guards/role-guard';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import { SessionAuthGuard } from '../../../usuarios/presentation/guards/session-auth.guard';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import { HistorialDiarioException } from '../../application/exceptions/historial-diario.exception';
import { ListarHistorialDiarioUseCase } from '../../application/use-cases/listar-historial-diario.use-case';
import { AuditoriaDiarioRepository } from '../../domain/repositories/auditoria-diario.repository';
import type { HistorialDiario } from '../../domain/results/historial-diario';
import { HistorialDiarioFilter } from '../filters/historial-diario.filter';
import { leerConsultaHistorial } from '../http/historial-diario.query';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Controller('diario/entradas')
@UseGuards(SessionAuthGuard, RolesGuard)
@Roles(Rol.ESTUDIANTE)
@UseFilters(HistorialDiarioFilter)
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
    // RF-48: el titular siempre sale de la sesión; pedir otro id se audita.
    const idUsuario = request.autenticacion.sesion.id_usuario;
    const intento = query.id_usuario;
    if (
      intento !== undefined &&
      (typeof intento !== 'string' ||
        intento.toLowerCase() !== idUsuario.toLowerCase())
    ) {
      const objetivo =
        typeof intento === 'string' && UUID.test(intento) ? intento : null;
      // El 403 se mantiene aunque falle la bitácora; el fallo queda en el log.
      await this.auditoria
        .registrarIntentoAccesoAjeno(idUsuario, objetivo)
        .catch(() => {
          this.logger.error(
            `No se pudo auditar el acceso denegado al historial del diario. Actor: ${idUsuario}`,
          );
        });
      throw new HistorialDiarioException('DIARIO_ACCESO_NO_PERMITIDO');
    }

    return this.listarHistorial.execute(
      idUsuario,
      leerConsultaHistorial(query),
    );
  }
}
