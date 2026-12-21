import { Body, Controller, HttpCode, Param, ParseUUIDPipe, Patch, UseGuards } from '@nestjs/common';
import { Roles } from '../../../shared/presentation/decorators/roles.decorator';
import { RolesGuard } from '../../../shared/presentation/guards/role-guard';
import { AlcanceSesion } from '../../usuarios/domain/enums/alcance-sesion.enum';
import { Rol } from '../../usuarios/domain/enums/rol.enum';
import { AlcancesSesion } from '../../usuarios/presentation/decorators/alcances-sesion.decorator';
import { CsrfSessionGuard } from '../../usuarios/presentation/guards/csrf-session.guard';
import { SessionAuthGuard } from '../../usuarios/presentation/guards/session-auth.guard';
import { SessionScopeGuard } from '../../usuarios/presentation/guards/session-scope.guard';
import { ActualizarHistoriaUnidadDtoRequest, HistoriaUnidadDtoResponse } from '../application/dto/unidadTemporal/actualizar-historia-unidad.dto';
import { ActualizarHistoriaUnidadUseCase } from '../application/use-cases/unidad-temporal/actualizar-historia-unidad.use-case';

@Controller('v1/m04/unidades')
export class HistoriaUnidadController {
  constructor(private readonly actualizarHistoria: ActualizarHistoriaUnidadUseCase) {}

  @Patch(':id_unidad_temporal')
  @HttpCode(200)
  @AlcancesSesion(AlcanceSesion.COMPLETA)
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  actualizar(
    @Param('id_unidad_temporal', ParseUUIDPipe) idUnidad: string,
    @Body() dto: ActualizarHistoriaUnidadDtoRequest,
  ): Promise<HistoriaUnidadDtoResponse> {
    return this.actualizarHistoria.execute(idUnidad, dto);
  }
}
