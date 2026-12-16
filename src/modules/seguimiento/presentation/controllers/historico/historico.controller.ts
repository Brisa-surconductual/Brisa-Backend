import { Controller, Get, Header, Query, UseFilters } from '@nestjs/common';
import { AccesoEstudiante } from '../../../../chat/presentation/decorators/acceso.decorators';
import { IdUsuarioSesion } from '../../../../chat/presentation/decorators/id-usuario-sesion.decorator';
import { ConsultarHistoricoDtoRequest } from '../../../application/dto/historico/consultar-historico.dto-request';
import { ConsultarHistoricoUseCase } from '../../../application/use-cases/progreso/consultar-historico.use-case';
import { HistoricoFilter } from '../../filters/historico.filter';

/** `GET /seguimiento/me/historico`: el usuario sale de la sesión (RF-81). */
@Controller('seguimiento/me/historico')
@AccesoEstudiante()
@UseFilters(HistoricoFilter)
export class HistoricoController {
  constructor(private readonly consultar: ConsultarHistoricoUseCase) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  obtener(
    @IdUsuarioSesion() idUsuario: string,
    @Query() consulta: ConsultarHistoricoDtoRequest,
  ) {
    return this.consultar.execute(idUsuario, consulta);
  }
}
