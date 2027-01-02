import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UploadedFiles,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { Roles } from '../../../../shared/presentation/decorators/roles.decorator';
import { SinAuditoriaGeneral } from '../../../../shared/presentation/decorators/sin-auditoria-general.decorator';
import { RolesGuard } from '../../../../shared/presentation/guards/role-guard';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import { AlcanceSesion } from '../../../usuarios/domain/enums/alcance-sesion.enum';
import { AlcancesSesion } from '../../../usuarios/presentation/decorators/alcances-sesion.decorator';
import { PermitirDisenoBrisa } from '../../../usuarios/presentation/decorators/permitir-diseno-brisa.decorator';
import { SessionAuthGuard } from '../../../usuarios/presentation/guards/session-auth.guard';
import { SessionScopeGuard } from '../../../usuarios/presentation/guards/session-scope.guard';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import { GestionarRecursosBrisaUseCase } from '../../application/use-cases/recursos/gestionar-recursos-brisa.use-case';
import { EtapaBrisa } from '../../domain/enums/etapa-brisa.enum';
import type {
  Archivo,
  Archivos,
} from '../../domain/policies/recursos-brisa.policy';
import { CsrfEnEscriturasGuard } from '../guards/csrf-en-escrituras.guard';
import { DisenoBrisaGuard, actorBrisa } from '../guards/diseno-brisa.guard';
import { RecursosBrisaFilter } from '../filters/recursos-brisa.filter';
import {
  CrearRecursoDto,
  FiltroRecursosDto,
  VersionRecursoDto,
} from './recursos-brisa.dto-request';

const campos = ['archivo', 'icono_192', 'icono_512', 'badge'] as const;
type Carga = Partial<Record<keyof Archivos, Archivo[]>>;

@Controller(['m06/admin/recursos', 'api/v1/m06/admin/recursos'])
@SinAuditoriaGeneral()
@PermitirDisenoBrisa()
@AlcancesSesion(AlcanceSesion.COMPLETA)
@Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
@UseGuards(
  SessionAuthGuard,
  SessionScopeGuard,
  RolesGuard,
  CsrfEnEscriturasGuard,
)
@UseFilters(RecursosBrisaFilter)
export class RecursosBrisaController {
  constructor(private readonly recursos: GestionarRecursosBrisaUseCase) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  listar(
    @Req() req: AuthenticatedSessionRequest,
    @Query() filtro: FiltroRecursosDto,
  ) {
    const diseno = req.autenticacion.usuario.disenoBrisa;
    if (diseno === false)
      throw new ForbiddenException('No tiene permisos para gestionar a Brisa.');
    return this.recursos.listar(filtro.tipo_recurso, diseno === true);
  }

  @Get(':id/versiones')
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(DisenoBrisaGuard)
  versiones(@Param('id', ParseUUIDPipe) id: string) {
    return this.recursos.versiones(id);
  }

  @Post()
  @UseGuards(DisenoBrisaGuard)
  @UseInterceptors(
    FileFieldsInterceptor(
      campos.map((name) => ({ name, maxCount: 1 })),
      {
        limits: {
          fileSize: 300 * 1024,
          files: 4,
          fields: 6,
          fieldSize: 1024,
          parts: 11,
        },
      },
    ),
  )
  cargar(
    @Req() req: AuthenticatedSessionRequest,
    @Body() dto: CrearRecursoDto,
    @UploadedFiles() archivos: Carga,
  ) {
    const entrada: Archivos = {};
    for (const campo of campos) {
      const archivo = archivos?.[campo]?.[0];
      if (archivo) entrada[campo] = archivo;
    }
    return this.recursos.cargar(
      actorBrisa(req),
      {
        tipo: dto.tipo_recurso,
        id: dto.id_recurso,
        etapa: dto.id_etapa ?? null,
        expresion: dto.expresion ?? null,
        texto: dto.texto_alternativo ?? null,
        nombre: dto.nombre,
      },
      entrada,
    );
  }

  @Post(':id/publicar')
  @HttpCode(200)
  @UseGuards(DisenoBrisaGuard)
  publicar(
    @Req() req: AuthenticatedSessionRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionRecursoDto,
  ) {
    return this.recursos.cambiar(
      actorBrisa(req),
      id,
      'PUBLICAR',
      dto.version_recurso ? Number(dto.version_recurso) : undefined,
    );
  }

  @Post(':id/restaurar')
  @HttpCode(200)
  @UseGuards(DisenoBrisaGuard)
  restaurar(
    @Req() req: AuthenticatedSessionRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionRecursoDto,
  ) {
    if (!dto.version_recurso)
      throw new BadRequestException('Indique la versión que desea restaurar.');
    return this.recursos.cambiar(
      actorBrisa(req),
      id,
      'RESTAURAR',
      Number(dto.version_recurso),
    );
  }

  @Post(':id/archivar')
  @HttpCode(200)
  @UseGuards(DisenoBrisaGuard)
  archivar(
    @Req() req: AuthenticatedSessionRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.recursos.cambiar(actorBrisa(req), id, 'ARCHIVAR');
  }
}

@Controller(['m06/recursos', 'api/v1/m06/recursos'])
@UseFilters(RecursosBrisaFilter)
export class IdentidadBrisaController {
  constructor(private readonly recursos: GestionarRecursosBrisaUseCase) {}

  @Get('identidad')
  @Header('Cache-Control', 'public, max-age=60')
  identidad(
    @Query('id_etapa', new ParseEnumPipe(EtapaBrisa, { optional: true }))
    etapa?: EtapaBrisa,
  ) {
    return this.recursos.identidad(etapa);
  }
}
