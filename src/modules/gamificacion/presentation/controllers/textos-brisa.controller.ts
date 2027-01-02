import {
  ArgumentsHost,
  Body,
  Catch,
  Controller,
  ExceptionFilter,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { SinAuditoriaGeneral } from '../../../../shared/presentation/decorators/sin-auditoria-general.decorator';
import { Roles } from '../../../../shared/presentation/decorators/roles.decorator';
import { RolesGuard } from '../../../../shared/presentation/guards/role-guard';
import { AlcanceSesion } from '../../../usuarios/domain/enums/alcance-sesion.enum';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import { AlcancesSesion } from '../../../usuarios/presentation/decorators/alcances-sesion.decorator';
import { SessionAuthGuard } from '../../../usuarios/presentation/guards/session-auth.guard';
import { SessionScopeGuard } from '../../../usuarios/presentation/guards/session-scope.guard';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import {
  GestionarTextosBrisaUseCase,
  RechazoLenguaje,
} from '../../application/use-cases/textos/gestionar-textos-brisa.use-case';
import { ErrorTextoBrisa } from '../../domain/repositories/textos-brisa.repository';
import { CsrfEnEscriturasGuard } from '../guards/csrf-en-escrituras.guard';
import { actorBrisa } from '../guards/diseno-brisa.guard';
import {
  ContextoVozDto,
  RestaurarTextoDto,
  TextoBrisaDto,
} from './textos-brisa.dto-request';

@Catch(ErrorTextoBrisa)
class TextosBrisaFilter implements ExceptionFilter {
  catch(error: ErrorTextoBrisa, host: ArgumentsHost) {
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(error.estado)
      .json({
        statusCode: error.estado,
        message: error.message,
        ...(error instanceof RechazoLenguaje ? error.borrador : {}),
      });
  }
}

@Controller(['m06/admin/textos', 'api/v1/m06/admin/textos'])
@SinAuditoriaGeneral()
@AlcancesSesion(AlcanceSesion.COMPLETA)
@Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
@UseGuards(
  SessionAuthGuard,
  SessionScopeGuard,
  RolesGuard,
  CsrfEnEscriturasGuard,
)
@UseFilters(TextosBrisaFilter)
export class TextosBrisaController {
  constructor(private readonly textos: GestionarTextosBrisaUseCase) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  listar() {
    return this.textos.listar();
  }

  @Get('alertas')
  @Header('Cache-Control', 'private, no-store')
  alertas() {
    return this.textos.alertas();
  }

  @Post()
  crear(@Req() req: AuthenticatedSessionRequest, @Body() dto: TextoBrisaDto) {
    return this.guardar(req, dto);
  }

  @Post(':id/versiones')
  editar(
    @Req() req: AuthenticatedSessionRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TextoBrisaDto,
  ) {
    return this.guardar(req, dto, id);
  }

  private guardar(
    req: AuthenticatedSessionRequest,
    dto: TextoBrisaDto,
    id?: string,
  ) {
    return this.textos.guardar(
      actorBrisa(req),
      {
        situacion: dto.situacion_voz,
        tono: dto.tono,
        canal: dto.canal_texto,
        texto: dto.texto_brisa,
      },
      id,
    );
  }

  @Post(':id/publicar')
  @HttpCode(200)
  publicar(
    @Req() req: AuthenticatedSessionRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.textos.publicar(actorBrisa(req), id);
  }

  @Post(':id/restaurar')
  @HttpCode(200)
  restaurar(
    @Req() req: AuthenticatedSessionRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RestaurarTextoDto,
  ) {
    return this.textos.publicar(
      actorBrisa(req),
      id,
      Number(dto.version_recurso),
    );
  }
}

@Controller(['m06/textos', 'api/v1/m06/textos'])
@AlcancesSesion(AlcanceSesion.COMPLETA)
@UseGuards(SessionAuthGuard, SessionScopeGuard)
export class VozBrisaController {
  constructor(private readonly textos: GestionarTextosBrisaUseCase) {}

  @Get('voz')
  @Header('Cache-Control', 'private, no-store')
  consultar(@Query() dto: ContextoVozDto) {
    return this.textos.resolver({
      situacion: dto.situacion_voz,
      canal: dto.canal_texto,
    });
  }
}
