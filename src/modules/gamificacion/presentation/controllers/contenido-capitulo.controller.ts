import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { SinAuditoriaGeneral } from '../../../../shared/presentation/decorators/sin-auditoria-general.decorator';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import { GestionarContenidoCapituloUseCase } from '../../application/use-cases/capitulo/gestionar-contenido-capitulo.use-case';
import { AccesoGestionNarrativa } from '../decorators/acceso-gestion-narrativa.decorator';
import { actorBrisa } from '../guards/diseno-brisa.guard';
import {
  ContenidoCapituloDto,
  OpcionesCapituloDto,
} from './contenido-capitulo.dto-request';

@Controller(['m06/admin/capitulos', 'api/v1/m06/admin/capitulos'])
@AccesoGestionNarrativa()
@SinAuditoriaGeneral()
export class ContenidoCapituloController {
  constructor(private readonly contenido: GestionarContenidoCapituloUseCase) {}

  @Get('opciones')
  @Header('Cache-Control', 'no-store')
  opciones(@Query() query: OpcionesCapituloDto) {
    return this.contenido.opciones(
      query.id_unidad_temporal,
      query.id_etapa_brisa,
    );
  }

  @Get(':id/contenido')
  @Header('Cache-Control', 'no-store')
  consultar(@Param('id', ParseUUIDPipe) id: string) {
    return this.contenido.consultar(id);
  }

  @Put(':id/contenido')
  guardar(
    @Req() req: AuthenticatedSessionRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ContenidoCapituloDto,
  ) {
    return this.contenido.guardar(id, dto.aSemana(), actorBrisa(req));
  }

  @Post(':id/publicar')
  @HttpCode(200)
  publicar(
    @Req() req: AuthenticatedSessionRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.contenido.publicar(id, actorBrisa(req));
  }

  @Post(':id/inactivar')
  @HttpCode(200)
  inactivar(
    @Req() req: AuthenticatedSessionRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.contenido.inactivar(id, actorBrisa(req));
  }
}
