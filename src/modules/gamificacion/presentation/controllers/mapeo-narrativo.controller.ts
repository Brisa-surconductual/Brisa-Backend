import {
  ArgumentsHost,
  Body,
  Catch,
  Controller,
  ExceptionFilter,
  Get,
  Header,
  HttpCode,
  Post,
  Put,
  Query,
  Req,
  UseFilters,
} from '@nestjs/common';
import type { Response } from 'express';
import { HTTP_POR_TIPO } from '../../../../shared/presentation/filters/estado-error-http';
import { AccesoGestionAdministrativa } from '../decorators/acceso-gestion-administrativa.decorator';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import { GestionarMapeoNarrativoUseCase } from '../../application/use-cases/mapeo/gestionar-mapeo-narrativo.use-case';
import { ErrorMapeo } from '../../domain/policies/mapeo-narrativo.policy';
import { actorBrisa } from '../guards/diseno-brisa.guard';
import { GestionMapeoGuard } from '../guards/gestion-administrativa.guard';
import {
  ConsultaMapeoDto,
  MapeoNarrativoDto,
} from './mapeo-narrativo.dto-request';

@Catch(ErrorMapeo)
class MapeoFilter implements ExceptionFilter {
  catch(error: ErrorMapeo, host: ArgumentsHost) {
    const { statusCode } = HTTP_POR_TIPO[error.tipo];
    host.switchToHttp().getResponse<Response>().status(statusCode).json({
      statusCode,
      message: error.message,
      detalle: error.detalle,
    });
  }
}

@Controller(['m06/admin/mapeo', 'api/v1/m06/admin/mapeo'])
@AccesoGestionAdministrativa(GestionMapeoGuard)
@UseFilters(MapeoFilter)
export class MapeoNarrativoController {
  constructor(private readonly mapeo: GestionarMapeoNarrativoUseCase) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  consultar(@Query() query: ConsultaMapeoDto) {
    return this.mapeo.consultar(query.id_cronograma?.toLowerCase());
  }

  @Post('vista-previa')
  @HttpCode(200)
  previsualizar(@Body() dto: MapeoNarrativoDto) {
    return this.mapeo.previsualizar(dto.aPropuesta());
  }

  @Put()
  guardar(
    @Body() dto: MapeoNarrativoDto,
    @Req() req: AuthenticatedSessionRequest,
  ) {
    return this.mapeo.guardar(dto.aPropuesta(), actorBrisa(req));
  }
}
