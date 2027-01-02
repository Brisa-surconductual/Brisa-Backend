import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import { GestionarCatalogoLogrosUseCase } from '../../application/use-cases/logros/gestionar-catalogo-logros.use-case';
import { AccesoGestionAdministrativa } from '../decorators/acceso-gestion-administrativa.decorator';
import { actorBrisa } from '../guards/diseno-brisa.guard';
import { GestionLogrosGuard } from '../guards/gestion-administrativa.guard';
import { FiltroLogrosDto, LogroDto } from './catalogo-logros.dto-request';

@Controller(['m06/admin/logros', 'api/v1/m06/admin/logros'])
@AccesoGestionAdministrativa(GestionLogrosGuard)
export class CatalogoLogrosController {
  constructor(private readonly catalogo: GestionarCatalogoLogrosUseCase) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  listar(@Query() filtro: FiltroLogrosDto) {
    return this.catalogo.listar(filtro.estado_logro);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  consultar(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalogo.consultar(id);
  }

  @Get(':id/versiones')
  @Header('Cache-Control', 'no-store')
  versiones(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalogo.versiones(id);
  }

  @Post()
  crear(@Body() dto: LogroDto, @Req() req: AuthenticatedSessionRequest) {
    return this.catalogo.guardar(actorBrisa(req), dto.aCambio());
  }

  @Patch(':id')
  editar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LogroDto,
    @Req() req: AuthenticatedSessionRequest,
  ) {
    return this.catalogo.guardar(actorBrisa(req), dto.aCambio(), id);
  }
}
