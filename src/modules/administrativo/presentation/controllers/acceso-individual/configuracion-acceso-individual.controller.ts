import {
  Body,
  Controller,
  Get,
  Header,
  Put,
  Req,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../../../../../shared/presentation/decorators/roles.decorator';
import { SinAuditoriaGeneral } from '../../../../../shared/presentation/decorators/sin-auditoria-general.decorator';
import { RolesGuard } from '../../../../../shared/presentation/guards/role-guard';
import { AlcanceSesion } from '../../../../usuarios/domain/enums/alcance-sesion.enum';
import { Rol } from '../../../../usuarios/domain/enums/rol.enum';
import { AlcancesSesion } from '../../../../usuarios/presentation/decorators/alcances-sesion.decorator';
import { CsrfSessionGuard } from '../../../../usuarios/presentation/guards/csrf-session.guard';
import { SessionAuthGuard } from '../../../../usuarios/presentation/guards/session-auth.guard';
import { SessionScopeGuard } from '../../../../usuarios/presentation/guards/session-scope.guard';
import type { AuthenticatedSessionRequest } from '../../../../usuarios/presentation/http/authenticated-session-request';
import { CambiarModalidadAccesoDtoRequest } from '../../../application/dto/acceso-individual/modalidad-acceso.dto-request';
import { CambiarModalidadAccesoUseCase } from '../../../application/use-cases/acceso-individual/cambiar-modalidad-acceso.use-case';
import { ConsultarModalidadAccesoUseCase } from '../../../application/use-cases/acceso-individual/consultar-modalidad-acceso.use-case';
import { CambioModalidadDenegadoFilter } from '../../filters/cambio-modalidad-denegado.filter';
import { SolicitudInvalidaPermisosFilter } from '../../filters/solicitud-invalida-permisos.filter';
import { contextoAuditoria } from '../../http/contexto-auditoria';

/**
 * RF-04: modalidad global de acceso individual. El equipo administrativo la
 * consulta; solo COORDINADOR_PSI la cambia.
 */
// El cambio se audita en el caso de uso; repetir la vigente no deja registro.
@SinAuditoriaGeneral()
@Controller('admin/configuracion/acceso-individual')
@AlcancesSesion(AlcanceSesion.COMPLETA)
@UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard)
@UseFilters(SolicitudInvalidaPermisosFilter)
export class ConfiguracionAccesoIndividualController {
  constructor(
    private readonly consultarModalidad: ConsultarModalidadAccesoUseCase,
    private readonly cambiarModalidad: CambiarModalidadAccesoUseCase,
  ) {}

  @Get()
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @Header('Cache-Control', 'no-store')
  consultar() {
    return this.consultarModalidad.execute();
  }

  @Put()
  @Roles(Rol.COORDINADOR_PSI)
  @UseGuards(CsrfSessionGuard)
  @UseFilters(CambioModalidadDenegadoFilter)
  @Header('Cache-Control', 'no-store')
  cambiar(
    @Body() dto: CambiarModalidadAccesoDtoRequest,
    @Req() request: AuthenticatedSessionRequest,
  ) {
    return this.cambiarModalidad.execute(
      contextoAuditoria(request),
      dto.modalidad,
    );
  }
}
