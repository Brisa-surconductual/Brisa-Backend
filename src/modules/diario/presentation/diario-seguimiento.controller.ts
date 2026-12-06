import {
  Controller,
  Get,
  Header,
  Param,
  Query,
  Req,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedInternalModuleRequest } from '../../cronograma/presentation/http/authenticated-internal-module-request';
import { ConsultarDatosDiarioSeguimientoUseCase } from '../application/use-cases/consultar-datos-diario-seguimiento.use-case';
import type { DatosDiarioSeguimiento } from '../domain/results/datos-diario-seguimiento';
import { DatosDiarioSeguimientoFilter } from './filters/datos-diario-seguimiento.filter';
import { DiarioModuloInternoGuard } from './guards/diario-modulo-interno.guard';
import { leerSolicitudSeguimiento } from './http/datos-diario-seguimiento.query';

/**
 * RF-51 por HTTP interno (credencial de módulo). M-05 en proceso usa
 * DatosDiarioSeguimientoPort; ambos comparten el mismo caso de uso.
 */
@Controller('internal/diario/usuarios')
@UseGuards(DiarioModuloInternoGuard)
@UseFilters(DatosDiarioSeguimientoFilter)
export class DiarioSeguimientoController {
  constructor(
    private readonly consultar: ConsultarDatosDiarioSeguimientoUseCase,
  ) {}

  @Get(':id_usuario/seguimiento')
  @Header('Cache-Control', 'no-store')
  obtener(
    @Param('id_usuario') idUsuario: string,
    @Query() query: Record<string, unknown>,
    @Req() request: AuthenticatedInternalModuleRequest,
  ): Promise<DatosDiarioSeguimiento> {
    return this.consultar.execute(
      {
        id: request.moduloInterno.id_modulo,
        codigo: request.moduloInterno.codigo_modulo,
      },
      leerSolicitudSeguimiento(idUsuario, query),
    );
  }
}
