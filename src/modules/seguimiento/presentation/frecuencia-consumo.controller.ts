import {
  Controller,
  Get,
  Header,
  ParseUUIDPipe,
  Query,
  UseFilters,
} from '@nestjs/common';
import { AccesoEstudiante } from '../../chat/presentation/decorators/acceso.decorators';
import { IdUsuarioSesion } from '../../chat/presentation/decorators/id-usuario-sesion.decorator';
import { ConsultarFrecuenciaConsumoUseCase } from '../application/use-cases/consultar-frecuencia-consumo.use-case';
import { UnidadConsumoNoEncontradaException } from '../domain/exceptions/unidad-consumo-no-encontrada.exception';
import { FrecuenciaConsumoFilter } from './frecuencia-consumo.filter';

@Controller('seguimiento/me/frecuencia-consumo')
@AccesoEstudiante()
@UseFilters(FrecuenciaConsumoFilter)
export class FrecuenciaConsumoController {
  constructor(private readonly consultar: ConsultarFrecuenciaConsumoUseCase) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  obtener(
    @IdUsuarioSesion() idUsuario: string,
    @Query(
      'id_unidad_temporal',
      new ParseUUIDPipe({
        optional: true,
        exceptionFactory: () => new UnidadConsumoNoEncontradaException(),
      }),
    )
    idUnidad?: string,
  ) {
    return this.consultar.execute(idUsuario, idUnidad);
  }
}
