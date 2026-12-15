import { Controller, Get, Header, UseFilters } from '@nestjs/common';
import { AccesoEstudiante } from '../../chat/presentation/decorators/acceso.decorators';
import { IdUsuarioSesion } from '../../chat/presentation/decorators/id-usuario-sesion.decorator';
import { ConsultarRachaUseCase } from '../application/use-cases/consultar-racha.use-case';
import { RachaFilter } from './racha.filter';

@Controller('seguimiento/me/racha')
@AccesoEstudiante()
@UseFilters(RachaFilter)
export class RachaController {
  constructor(private readonly consultar: ConsultarRachaUseCase) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  obtener(@IdUsuarioSesion() idUsuario: string) {
    return this.consultar.execute(idUsuario);
  }
}
