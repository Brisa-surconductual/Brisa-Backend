import { Controller, Get, Header, UseFilters } from '@nestjs/common';
import { AccesoEstudiante } from '../../chat/presentation/decorators/acceso.decorators';
import { IdUsuarioSesion } from '../../chat/presentation/decorators/id-usuario-sesion.decorator';
import { ConsultarUltimoCierreUseCase } from '../application/use-cases/progreso/consultar-ultimo-cierre.use-case';
import { ProgresoFilter } from './progreso.filter';

@Controller('seguimiento/me/cierres')
@AccesoEstudiante()
@UseFilters(ProgresoFilter)
export class CierresController {
  constructor(private readonly consultar: ConsultarUltimoCierreUseCase) {}

  @Get('ultimo')
  @Header('Cache-Control', 'no-store')
  ultimo(@IdUsuarioSesion() idUsuario: string) {
    return this.consultar.execute(idUsuario);
  }
}
