import { Controller, Get, Header, UseFilters } from '@nestjs/common';
import { AccesoEstudiante } from '../../chat/presentation/decorators/acceso.decorators';
import { IdUsuarioSesion } from '../../chat/presentation/decorators/id-usuario-sesion.decorator';
import { ConsultarResumenSeguimientoUseCase } from '../application/use-cases/progreso/consultar-resumen-seguimiento.use-case';
import { ProgresoFilter } from './progreso.filter';

/** `GET /seguimiento/me/resumen`: el usuario sale de la sesión, nunca de la solicitud. */
@Controller('seguimiento/me/resumen')
@AccesoEstudiante()
@UseFilters(ProgresoFilter)
export class ResumenSeguimientoController {
  constructor(private readonly consultar: ConsultarResumenSeguimientoUseCase) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  obtener(@IdUsuarioSesion() idUsuario: string) {
    return this.consultar.execute(idUsuario);
  }
}
