import {
  Controller,
  Get,
  Header,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedInternalModuleRequest } from '../../cronograma/presentation/http/authenticated-internal-module-request';
import { ConsultarDatosDiarioSeguimientoUseCase } from '../application/use-cases/consultar-datos-diario-seguimiento.use-case';
import { DiarioModuloInternoGuard } from './guards/diario-modulo-interno.guard';

@Controller('internal/diario/usuarios')
@UseGuards(DiarioModuloInternoGuard)
export class DiarioSeguimientoController {
  constructor(
    private readonly consultar: ConsultarDatosDiarioSeguimientoUseCase,
  ) {}

  @Get(':id_usuario/seguimiento')
  @Header('Cache-Control', 'no-store')
  obtener(
    @Param('id_usuario') idUsuario: string,
    @Query() filtros: Record<string, unknown>,
    @Req() request: AuthenticatedInternalModuleRequest,
  ) {
    return this.consultar.execute(
      {
        id: request.moduloInterno.id_modulo,
        codigo: request.moduloInterno.codigo_modulo,
      },
      idUsuario,
      filtros,
    );
  }
}
