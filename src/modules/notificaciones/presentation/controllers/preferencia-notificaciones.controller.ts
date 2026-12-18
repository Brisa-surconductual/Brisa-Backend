import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Put,
  Req,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../../../../shared/presentation/decorators/roles.decorator';
import { RolesGuard } from '../../../../shared/presentation/guards/role-guard';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import { CsrfSessionGuard } from '../../../usuarios/presentation/guards/csrf-session.guard';
import { SessionAuthGuard } from '../../../usuarios/presentation/guards/session-auth.guard';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import { ActualizarPreferenciaDtoRequest } from '../../application/dto/preferencia/actualizar-preferencia.dto-request';
import { ActualizarPreferenciaNotificacionesUseCase } from '../../application/use-cases/actualizar-preferencia-notificaciones.use-case';
import { ConsultarPreferenciaNotificacionesUseCase } from '../../application/use-cases/consultar-preferencia-notificaciones.use-case';
import type { PreferenciaNotificaciones } from '../../domain/entities/preferencia-notificaciones.entity';
import { HistorialNotificacionesFilter } from '../filters/historial-notificaciones.filter';

function aRespuesta(p: PreferenciaNotificaciones) {
  return {
    activas: p.activas,
    actualizado_en: p.actualizadoEn?.toISOString() ?? null,
  };
}

/** RF-96: cada usuario, de cualquier rol, controla solo su propia preferencia. */
@Controller('notificaciones/preferencia')
@Roles(Rol.ESTUDIANTE, Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
@UseFilters(HistorialNotificacionesFilter)
export class PreferenciaNotificacionesController {
  constructor(
    private readonly consultar: ConsultarPreferenciaNotificacionesUseCase,
    private readonly actualizar: ActualizarPreferenciaNotificacionesUseCase,
  ) {}

  @Get()
  @UseGuards(SessionAuthGuard, RolesGuard)
  @Header('Cache-Control', 'no-store')
  async obtener(@Req() request: AuthenticatedSessionRequest) {
    return aRespuesta(
      await this.consultar.execute(request.autenticacion.sesion.id_usuario),
    );
  }

  @Put()
  @UseGuards(SessionAuthGuard, RolesGuard, CsrfSessionGuard)
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async cambiar(
    @Req() request: AuthenticatedSessionRequest,
    @Body() body: ActualizarPreferenciaDtoRequest,
  ) {
    const r = await this.actualizar.execute(
      request.autenticacion.sesion.id_usuario,
      body.activas,
    );
    return { ...aRespuesta(r), canceladas: r.canceladas };
  }
}
