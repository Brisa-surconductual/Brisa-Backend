import {
  Controller,
  Get,
  Header,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { SessionAuthGuard } from '../../../usuarios/presentation/guards/session-auth.guard';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import { ConsultaDiarioAdministrativoDtoRequest } from '../../application/dto/diario-administrativo.dto-request';
import { CodigoParticipanteDtoRequest } from '../../application/dto/seguimiento-individual/seguimiento-individual.dto-request';
import { ConsultarDiarioAdministrativoUseCase } from '../../application/use-cases/consultar-diario-administrativo.use-case';
import { DiarioAdministrativoGuard } from '../guards/diario-administrativo.guard';
import { contextoAuditoria } from '../http/contexto-auditoria';

@Controller('admin/participantes/:codigo_participante')
@UseGuards(SessionAuthGuard, DiarioAdministrativoGuard)
export class DiarioAdministrativoController {
  constructor(
    private readonly consultar: ConsultarDiarioAdministrativoUseCase,
  ) {}

  @Get('diario')
  @Header('Cache-Control', 'no-store')
  obtener(
    @Param() params: CodigoParticipanteDtoRequest,
    @Query() pagina: ConsultaDiarioAdministrativoDtoRequest,
    @Req() request: AuthenticatedSessionRequest,
  ) {
    return this.consultar.execute(
      contextoAuditoria(request),
      params.codigo_participante,
      { offset: pagina.offset, limit: pagina.limit },
    );
  }
}
