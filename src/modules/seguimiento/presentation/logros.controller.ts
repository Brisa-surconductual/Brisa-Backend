import { Controller, Get, Header, UseFilters } from '@nestjs/common';
import { AccesoEstudiante } from '../../chat/presentation/decorators/acceso.decorators';
import { IdUsuarioSesion } from '../../chat/presentation/decorators/id-usuario-sesion.decorator';
import { ConsultarLogrosUseCase } from '../application/use-cases/progreso/consultar-logros.use-case';
import { ProgresoFilter } from './progreso.filter';

@Controller('seguimiento/me/logros')
@AccesoEstudiante()
@UseFilters(ProgresoFilter)
export class LogrosController {
  constructor(private readonly consultar: ConsultarLogrosUseCase) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  obtener(@IdUsuarioSesion() idUsuario: string) {
    return this.consultar.execute(idUsuario);
  }
}
