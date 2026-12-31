import { Controller, Get, Header, Query, Req, UseGuards } from '@nestjs/common';
import { Roles } from '../../../../shared/presentation/decorators/roles.decorator';
import { RolesGuard } from '../../../../shared/presentation/guards/role-guard';
import { AlcanceSesion } from '../../../usuarios/domain/enums/alcance-sesion.enum';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import { AlcancesSesion } from '../../../usuarios/presentation/decorators/alcances-sesion.decorator';
import { SessionAuthGuard } from '../../../usuarios/presentation/guards/session-auth.guard';
import { SessionScopeGuard } from '../../../usuarios/presentation/guards/session-scope.guard';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import type { PeriodoTrazabilidad } from '../../application/ports/trazabilidad-notificaciones.port';
import { ConsultarTrazabilidadNotificacionesUseCase } from '../../application/use-cases/consultar-trazabilidad-notificaciones.use-case';
import { TrazabilidadNotificacionesDto } from '../dto/trazabilidad-notificaciones.dto';
import { contextoAuditoria } from '../http/contexto-auditoria';
import { validarGestionContenido } from '../http/validar-gestion-contenido';

@Controller('admin/notificaciones')
@Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
@AlcancesSesion(AlcanceSesion.COMPLETA)
@UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard)
export class TrazabilidadNotificacionesController {
  constructor(
    private readonly trazabilidad: ConsultarTrazabilidadNotificacionesUseCase,
  ) {}

  @Get('trazabilidad')
  @Header('Cache-Control', 'no-store')
  consultar(
    @Req() request: AuthenticatedSessionRequest,
    @Query(
      validarGestionContenido(
        TrazabilidadNotificacionesDto,
        'PARAMETRO_INVALIDO',
      ),
    )
    periodo: PeriodoTrazabilidad,
  ) {
    return this.trazabilidad.execute(contextoAuditoria(request), periodo);
  }
}
