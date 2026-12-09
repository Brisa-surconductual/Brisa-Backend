import { UseFilters } from '@nestjs/common';
import { ErrorConversacionalFilter } from '../../filters/error-conversacional.filter';
import {
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';
import { ConsultarHistorialInteraccionesDtoRequest } from '../../../application/dto/historial-interacciones.dto-request';
import { HistorialInteraccionesDtoResponse } from '../../../application/dto/historial-interacciones.dto-response';
import { ConsultarHistorialInteraccionesUseCase } from '../../../application/use-cases/sesion/consultar-historial-interacciones.use-case';
import { AccesoEstudiante } from '../../decorators/acceso.decorators';
import { IdUsuarioSesion } from '../../decorators/id-usuario-sesion.decorator';

/** RF-31 / RF-32: historial reciente de la sesión (solo lectura, sin CSRF). */
@Controller('/chat/sesiones')
@UseFilters(ErrorConversacionalFilter)
@AccesoEstudiante()
export class HistorialInteraccionesController {
  constructor(
    private readonly consultar: ConsultarHistorialInteraccionesUseCase,
  ) {}

  @Get('/:id_sesion/historial')
  @Header('Cache-Control', 'no-store')
  obtener(
    @Param('id_sesion', new ParseUUIDPipe()) idSesion: string,
    @Query() consulta: ConsultarHistorialInteraccionesDtoRequest,
    @IdUsuarioSesion() idUsuario: string,
  ): Promise<HistorialInteraccionesDtoResponse> {
    return this.consultar.execute(idSesion, idUsuario, consulta);
  }
}
