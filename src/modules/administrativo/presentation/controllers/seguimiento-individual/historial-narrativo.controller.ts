import {
  Controller,
  Get,
  Header,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../../../../../shared/presentation/decorators/roles.decorator';
import { RolesGuard } from '../../../../../shared/presentation/guards/role-guard';
import { AlcanceSesion } from '../../../../usuarios/domain/enums/alcance-sesion.enum';
import { Rol } from '../../../../usuarios/domain/enums/rol.enum';
import { AlcancesSesion } from '../../../../usuarios/presentation/decorators/alcances-sesion.decorator';
import { SessionAuthGuard } from '../../../../usuarios/presentation/guards/session-auth.guard';
import { SessionScopeGuard } from '../../../../usuarios/presentation/guards/session-scope.guard';
import type { AuthenticatedSessionRequest } from '../../../../usuarios/presentation/http/authenticated-session-request';
import {
  HistorialBrisaDtoRequest,
  HistorialNarrativoDtoRequest,
} from '../../../application/dto/seguimiento-individual/historial-narrativo.dto-request';
import { CodigoParticipanteDtoRequest } from '../../../application/dto/seguimiento-individual/seguimiento-individual.dto-request';
import type {
  FiltroHistorialNarrativo,
  PaginaHistorialNarrativo,
} from '../../../../gamificacion/application/ports/consulta-bitacora-narrativa.port';
import { ConsultarHistorialBrisaUseCase } from '../../../application/use-cases/seguimiento-individual/consultar-historial-brisa.use-case';
import {
  ConsultarHistorialNarrativoUseCase,
  type HistorialNarrativoParticipante,
} from '../../../application/use-cases/seguimiento-individual/consultar-historial-narrativo.use-case';
import { AlcancePermiso } from '../../../domain/enums/alcance-permiso.enum';
import { RequierePermisoIndividual } from '../../decorators/requiere-permiso-individual.decorator';
import { contextoAuditoria } from '../../http/contexto-auditoria';
import {
  CODIGO_SIN_PERMISO_NARRATIVA,
  MENSAJE_SIN_PERMISO_NARRATIVA,
} from './progresion-narrativa.controller';

const aFiltro = (
  query: HistorialBrisaDtoRequest & Partial<HistorialNarrativoDtoRequest>,
): FiltroHistorialNarrativo => ({
  tipoEvento: query.tipo_evento,
  desde: query.desde ? new Date(query.desde) : undefined,
  hasta: query.hasta ? new Date(query.hasta) : undefined,
  offset: query.offset,
  limit: query.limit,
});

/** RF-119: cambios de la historia de un participante. */
@Controller('admin/participantes/:codigo_participante')
@Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
@AlcancesSesion(AlcanceSesion.COMPLETA)
@UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard)
export class HistorialNarrativoController {
  constructor(private readonly historial: ConsultarHistorialNarrativoUseCase) {}

  @Get('historial-narrativo')
  @Header('Cache-Control', 'no-store')
  @RequierePermisoIndividual(AlcancePermiso.PROGRESION_NARRATIVA, {
    codigo: CODIGO_SIN_PERMISO_NARRATIVA,
    mensaje: MENSAJE_SIN_PERMISO_NARRATIVA,
  })
  consultar(
    @Param() params: CodigoParticipanteDtoRequest,
    @Query() query: HistorialNarrativoDtoRequest,
    @Req() request: AuthenticatedSessionRequest,
  ): Promise<HistorialNarrativoParticipante | null> {
    return this.historial.execute(
      contextoAuditoria(request),
      params.codigo_participante,
      aFiltro(query),
    );
  }
}

/** RF-119: cambios administrativos sobre Brisa; no hay datos de estudiantes. */
@Controller('admin/narrativa')
@Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
@AlcancesSesion(AlcanceSesion.COMPLETA)
@UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard)
export class HistorialBrisaController {
  constructor(private readonly historial: ConsultarHistorialBrisaUseCase) {}

  @Get('brisa/historial')
  @Header('Cache-Control', 'no-store')
  consultar(
    @Query() query: HistorialBrisaDtoRequest,
  ): Promise<PaginaHistorialNarrativo> {
    return this.historial.execute(aFiltro(query));
  }
}
