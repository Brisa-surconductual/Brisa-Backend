import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { CreacionUnidadTemporalUseCase } from '../application/use-cases/unidad-temporal/crear-unidad-temporal.use-case';
import { UnidadTemporalDtoRequest } from '../application/dto/contenidoUnidadTemporal/crear-unidad-temporal.dto-request';
import { UnidadTemporalDtoResponse } from '../application/dto/contenidoUnidadTemporal/crear-unidad-temporal.dto-response';
import { SessionAuthGuard } from '../../usuarios/presentation/guards/session-auth.guard';
import { SessionScopeGuard } from '../../usuarios/presentation/guards/session-scope.guard';
import { RolesGuard } from '../../../shared/presentation/guards/role-guard';
import { AlcancesSesion } from '../../usuarios/presentation/decorators/alcances-sesion.decorator';
import { Roles } from '../../../shared/presentation/decorators/roles.decorator';
import { AlcanceSesion } from '../../usuarios/domain/enums/alcance-sesion.enum';
import { CsrfSessionGuard } from '../../usuarios/presentation/guards/csrf-session.guard';
import { Rol } from '../../usuarios/domain/enums/rol.enum';
import { ActualizarContenidoDtoRequest } from '../application/dto/contenido/actualizar-contenido.dto-request';
import { ContenidoDtoResponse } from '../application/dto/contenido/contenido.dto-response';
import { CrearContenidoDtoRequest } from '../application/dto/contenido/crear-contenido.dto-request';
import { EliminarContenidoDtoResponse } from '../application/dto/contenido/eliminar-contenido.dto-response';
import { ActualizarContenidoUseCase } from '../application/use-cases/contenido/actualizar-contenido.use-case';
import { CrearContenidoUseCase } from '../application/use-cases/contenido/crear-contenido.use-case';
import { EliminarContenidoUseCase } from '../application/use-cases/contenido/eliminar-contenido.use-case';
import { CrearRecursoContenidoDtoRequest } from '../application/dto/recursoContenido/crear-recurso-contenido.dto-request';
import { RecursoContenidoDtoResponse } from '../application/dto/recursoContenido/recurso-contenido.dto-response';
import { CrearRecursoContenidoUseCase } from '../application/use-cases/recurso-contenido/crear-recurso-contenido.use-case';
import { AsociarContenidoUnidadTemporalUseCase } from '../application/use-cases/asociasion-unidad-temporal-contenido/asociar-contenido-unidad-temporal.use-case';
import { crearContenidoCronogramaDtoRequest } from '../application/dto/contenidoUnidadTemporal/crear-contenido-cronograma.dto-request';
import { crearContenidoCronogramaDtoResponse } from '../application/dto/contenidoUnidadTemporal/crear-contenido-cronograma.dto-response.dto';
import { ActualizarDisponibilidadContenidoUseCase } from '../application/use-cases/contenido/actualizar-disponibilidad-contenido.use-case';
import { ActualizarDisponibilidadContenidoDtoRequest } from '../application/dto/contenido/actualizar-disponibilidad-contenido.dto-request';
import { ActualizarDisponibilidadContenidoDtoResponse } from '../application/dto/contenido/actualizar-disponibilidad-contenido.dto-response';
import { SolicitarUrlSubidaRecursoDtoRequest } from '../application/dto/recursoContenido/solicitar-url-subida-recurso.dto-request';
import { UrlSubidaRecursoDtoResponse } from '../application/dto/recursoContenido/url-subida-recurso.dto-response';
import { SolicitarUrlSubidaRecursoUseCase } from '../application/use-cases/recurso-contenido/solicitar-url-subida-recurso.use-case';
import { ListarModulosDestinoUseCase } from '../application/use-cases/modulos/listar-modulos-destino.use-case';
import { ModuloDestinoDtoResponse } from '../application/dto/modulosDestino/modulo-destino.dto-response';
import { ReordenarRecursosContenidoDtoRequest } from '../application/dto/recursoContenido/reordenar-recursos-contenido.dto-request';
import { ReordenarRecursosContenidoDtoResponse } from '../application/dto/recursoContenido/reordenar-recursos-contenido.dto-response';
import { ReordenarRecursosContenidoUseCase } from '../application/use-cases/recurso-contenido/reordenar-recursos-contenido.use-case';
import { ActualizarRecursoContenidoDtoRequest } from '../application/dto/recursoContenido/actualizar-recurso-contenido.dto-request';
import { RecursoDetalleDtoResponse } from '../application/dto/recursoContenido/recurso-detalle.dto-response';
import {
  ActualizarRecursoContenidoUseCase,
  EliminarRecursoContenidoUseCase,
  ListarRecursosContenidoUseCase,
} from '../application/use-cases/recurso-contenido/gestionar-recurso-contenido.use-cases';
import { ActualizarUnidadTemporalUseCase } from '../application/use-cases/unidad-temporal/actualizar-unidad-temporal.use-case';
import { ActualizarUnidadTemporalDtoRequest } from '../application/dto/unidadTemporal/actualizar-unidad-temporal.dto-request';
import { ActualizarUnidadTemporalDtoResponse } from '../application/dto/unidadTemporal/actualizar-unidad-temporal.dto-response';
import { EliminarAsociacionContenidoUnidadTemporalDtoResponse } from '../application/dto/contenidoUnidadTemporal/eliminar-asociacion-contenido-unidad-temporal.dto-response';
import { EliminarAsociacionContenidoUnidadTemporalDtoRequest } from '../application/dto/contenidoUnidadTemporal/eliminar-asociacion-contenido-unidad-temporal.dto-request';
import { EliminarAsociacionContenidoUnidadTemporalUseCase } from '../application/use-cases/asociasion-unidad-temporal-contenido/eliminar-asosiacion-contenido-unidad-temporal.use-case';
import { RegistrarPausaAdministrativaDtoRequest } from '../application/dto/pausaAdministrativa/registrar-pausa-administrativa.dto-request';
import { RegistrarPausaAdministrativaDtoResponse } from '../application/dto/pausaAdministrativa/registrar-pausa-administrativa.dto-response';
import { RegistrarPausaAdministrativaUseCase } from '../application/use-cases/pausa-administrativa/registrar-pausa-administrativa.use-case';
import type { AuthenticatedSessionRequest } from '../../usuarios/presentation/http/authenticated-session-request';
import { ConsultarPausasAdministrativasUsuarioUseCase } from '../application/use-cases/pausa-administrativa/consultar-pausas-administrativas-usuario.use-case';
import { PausaAdministrativaDtoResponse } from '../application/dto/pausaAdministrativa/pausa-administrativa.dto-response';
import { AnularPausaAdministrativaUseCase } from '../application/use-cases/pausa-administrativa/anular-pausa-administrativa.use-case';
import { AnularPausaAdministrativaDtoResponse } from '../application/dto/pausaAdministrativa/anular-pausa-administrativa.dto-response';
import { EliminarUnidadTemporalUseCase } from '../application/use-cases/unidad-temporal/eliminar-unidad-temporal.use-case';
import { EliminarUnidadTemporalDtoRequest } from '../application/dto/unidadTemporal/eliminar-unidad-temporal.dto.request';
import { EliminarUnidadTemporalDtoResponse } from '../application/dto/unidadTemporal/eliminar-unidad-temporal.dto.response';
import { CronogramaCalendarioUseCase } from '../application/use-cases/cronograma/cronograma-calendario.use-case';
import { CatologoContenitosUseCase } from '../application/use-cases/contenido/catalogo-contenitos.use-case';
import { ContenidosExitentesDtoResponse } from '../application/dto/contenido/contenidos-exitentes.dto-response';
import { CrearCronogramaUseCase } from '../application/use-cases/cronograma/crear-cronograma.use-case';
import { CrearCronogramaDtoRequest } from '../application/dto/cronograma/crear-cronograma.dto-request';
import { CrearCronogramaDtoResponse } from '../application/dto/cronograma/crear-cronograma.dto-response';
import { ObtenerCronogramasUseCase } from '../application/use-cases/cronograma/obtener-cronogrmas.use-case';
import { ObtenerCronogramasDtoResponse } from '../application/dto/cronograma/obtener-cronogramas.dto-response';
import { ObtenerUnidadesTemporalesUseCase } from '../application/use-cases/unidad-temporal/obtener-unidades-temporales.use-case';
import { ObtenerUnidadesTemporalesDtoResponse } from '../application/dto/unidadTemporal/obtener-unidades-temporales.dto-response';
import { ConsultarPausasAdministraivasUseCase } from '../application/use-cases/pausa-administrativa/consultar-pausas-administraivas.use-case';
import { ConsultarPausasAdministrativasUsuarioDtoResponse } from '../application/dto/pausaAdministrativa/conusltar-pausas-administarivas.dto-response';
import { ConsultarCronogramaAsignadoParticipanteUseCase } from '../application/use-cases/pausa-administrativa/consultar-cronograma-asignado-participante.use-case';
import { CronogramaAsignadoParticipanteDtoResponse } from '../application/dto/pausaAdministrativa/cronograma-asignado-participante.dto-response';
import { AsignarCronogramaUsuarioUseCase } from '../application/use-cases/cronograma/asignar-cronograma.use-case';
import { AsignarCronogramaDtoRequest } from '../application/dto/cronograma/asignar-cronograma.dto-request';
import { AsignarCronogramaDtoResponse } from '../application/dto/cronograma/asignar-cronograma.dto-response';

@Controller('/cronograma')
export class CronogramaController {
  constructor(
    private readonly creacionUnidadTemporalUseCase: CreacionUnidadTemporalUseCase,
    private readonly crearContenidoUseCase: CrearContenidoUseCase,
    private readonly actualizarContenidoUseCase: ActualizarContenidoUseCase,
    private readonly eliminarContenidoUseCase: EliminarContenidoUseCase,
    private readonly crearRecursoContenidoUseCase: CrearRecursoContenidoUseCase,
    private readonly listarRecursosContenidoUseCase: ListarRecursosContenidoUseCase,
    private readonly solicitarUrlSubidaRecursoUseCase: SolicitarUrlSubidaRecursoUseCase,
    private readonly listarModulosDestinoUseCase: ListarModulosDestinoUseCase,
    private readonly reordenarRecursosContenidoUseCase: ReordenarRecursosContenidoUseCase,
    private readonly actualizarRecursoContenidoUseCase: ActualizarRecursoContenidoUseCase,
    private readonly eliminarRecursoContenidoUseCase: EliminarRecursoContenidoUseCase,
    private readonly asociarContenidoUnidadTemporalUseCase: AsociarContenidoUnidadTemporalUseCase,
    private readonly actualizarDisponibilidadContenido: ActualizarDisponibilidadContenidoUseCase,
    private readonly actualizarUnidadTemporalUseCase: ActualizarUnidadTemporalUseCase,
    private readonly eliminarAsociacionContenidoUnidadTemporalUseCase: EliminarAsociacionContenidoUnidadTemporalUseCase,
    private readonly registrarPausaAdministrativaUseCase: RegistrarPausaAdministrativaUseCase,
    private readonly consultarPausasAdministrativasUsuarioUseCase: ConsultarPausasAdministrativasUsuarioUseCase,
    private readonly anularPausaAdministrativaUseCase: AnularPausaAdministrativaUseCase,
    private readonly eliminarUnidadTemporalUseCase: EliminarUnidadTemporalUseCase,
    private readonly cronogramaCalendarioUseCase: CronogramaCalendarioUseCase,
    private readonly catalogoContenitosUseCase: CatologoContenitosUseCase,
    private readonly crearCronogramaUseCase: CrearCronogramaUseCase,
    private readonly obtenerCronogramasUseCase: ObtenerCronogramasUseCase,
    private readonly ObtenerUnidadesTemporalesUseCase: ObtenerUnidadesTemporalesUseCase,
    private readonly consultarPausasAdministraivasUseCase: ConsultarPausasAdministraivasUseCase,
    private readonly asignarCronogramaUsuarioUseCase: AsignarCronogramaUsuarioUseCase,
    private readonly consultarCronogramaAsignadoParticipanteUseCase: ConsultarCronogramaAsignadoParticipanteUseCase,
  ) {}

  @Post('/crear/unidad-temporal')
  @AlcancesSesion(AlcanceSesion.COMPLETA)
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async crearUnidadTemporal(
    @Body() dto: UnidadTemporalDtoRequest,
  ): Promise<UnidadTemporalDtoResponse> {
    return this.creacionUnidadTemporalUseCase.execute(dto);
  }

  @Post('/contenidos')
  @AlcancesSesion(AlcanceSesion.COMPLETA)
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async crearContenido(
    @Body() dto: CrearContenidoDtoRequest,
  ): Promise<ContenidoDtoResponse> {
    return this.crearContenidoUseCase.execute(dto);
  }

  @Patch('/contenidos/:id_contenido')
  @AlcancesSesion(AlcanceSesion.COMPLETA)
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async actualizarContenido(
    @Param('id_contenido', new ParseUUIDPipe()) idContenido: string,
    @Body() dto: ActualizarContenidoDtoRequest,
  ): Promise<ContenidoDtoResponse> {
    return this.actualizarContenidoUseCase.execute(idContenido, dto);
  }

  @Delete('/contenidos/:id_contenido')
  @AlcancesSesion(AlcanceSesion.COMPLETA)
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async eliminarContenido(
    @Param('id_contenido', new ParseUUIDPipe()) idContenido: string,
  ): Promise<EliminarContenidoDtoResponse> {
    return this.eliminarContenidoUseCase.execute(idContenido);
  }

  @Post('/recursos/url-subida')
  @AlcancesSesion(AlcanceSesion.COMPLETA)
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async solicitarUrlSubidaRecurso(
    @Body() dto: SolicitarUrlSubidaRecursoDtoRequest,
  ): Promise<UrlSubidaRecursoDtoResponse> {
    return this.solicitarUrlSubidaRecursoUseCase.execute(dto);
  }

  @Get('/modulos-destino')
  @AlcancesSesion(AlcanceSesion.COMPLETA)
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard)
  async listarModulosDestino(): Promise<ModuloDestinoDtoResponse[]> {
    return this.listarModulosDestinoUseCase.execute();
  }

  @Post('/recursos')
  @AlcancesSesion(AlcanceSesion.COMPLETA)
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async crearRecursoContenido(
    @Body() dto: CrearRecursoContenidoDtoRequest,
  ): Promise<RecursoContenidoDtoResponse> {
    return this.crearRecursoContenidoUseCase.execute(dto);
  }

  @Get('/contenidos/:id_contenido/recursos')
  @AlcancesSesion(AlcanceSesion.COMPLETA)
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard)
  async listarRecursosContenido(
    @Param('id_contenido', new ParseUUIDPipe()) idContenido: string,
  ): Promise<RecursoDetalleDtoResponse[]> {
    return this.listarRecursosContenidoUseCase.execute(idContenido);
  }

  @Patch('/recursos/:id_recurso')
  @AlcancesSesion(AlcanceSesion.COMPLETA)
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async actualizarRecursoContenido(
    @Param('id_recurso', new ParseUUIDPipe()) idRecurso: string,
    @Body() dto: ActualizarRecursoContenidoDtoRequest,
  ): Promise<RecursoDetalleDtoResponse> {
    return this.actualizarRecursoContenidoUseCase.execute(idRecurso, dto);
  }

  @Delete('/recursos/:id_recurso')
  @HttpCode(HttpStatus.NO_CONTENT)
  @AlcancesSesion(AlcanceSesion.COMPLETA)
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async eliminarRecursoContenido(
    @Param('id_recurso', new ParseUUIDPipe()) idRecurso: string,
  ): Promise<void> {
    return this.eliminarRecursoContenidoUseCase.execute(idRecurso);
  }

  @Patch('/contenidos/:id_contenido/recursos/orden')
  @AlcancesSesion(AlcanceSesion.COMPLETA)
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async reordenarRecursosContenido(
    @Param('id_contenido', new ParseUUIDPipe()) idContenido: string,
    @Body() dto: ReordenarRecursosContenidoDtoRequest,
  ): Promise<ReordenarRecursosContenidoDtoResponse> {
    return this.reordenarRecursosContenidoUseCase.execute(idContenido, dto);
  }

  @Post('/asociar-contenido-unidad-temporal')
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async asociarContenidoUnidadTemporal(
    @Body() dto: crearContenidoCronogramaDtoRequest,
  ): Promise<crearContenidoCronogramaDtoResponse> {
    return this.asociarContenidoUnidadTemporalUseCase.execute(dto);
  }

  @Patch('/actualizar-disponibilidad-contenido')
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async actualizarDisponibilidadContenidoAsociado(
    @Body() dto: ActualizarDisponibilidadContenidoDtoRequest,
  ): Promise<ActualizarDisponibilidadContenidoDtoResponse> {
    return this.actualizarDisponibilidadContenido.execute(dto);
  }

  @Patch('/actualizar-unidad-temporal')
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async actualizarUnidadTemporal(
    @Body() dto: ActualizarUnidadTemporalDtoRequest,
  ): Promise<ActualizarUnidadTemporalDtoResponse> {
    return this.actualizarUnidadTemporalUseCase.execute(dto);
  }

  @Delete('/eliminar-asociacion-contenido-unidad-temporal')
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async eliminarAsociacionContenidoUnidadTemporal(
    @Body() dto: EliminarAsociacionContenidoUnidadTemporalDtoRequest,
  ): Promise<EliminarAsociacionContenidoUnidadTemporalDtoResponse> {
    return this.eliminarAsociacionContenidoUnidadTemporalUseCase.execute(dto);
  }

  @Get('/usuarios/:id_usuario/cronograma-asignado')
  @Header('Cache-Control', 'no-store')
  @AlcancesSesion(AlcanceSesion.COMPLETA)
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard)
  async consultarCronogramaAsignado(
    @Param('id_usuario', new ParseUUIDPipe()) idUsuario: string,
  ): Promise<CronogramaAsignadoParticipanteDtoResponse> {
    return this.consultarCronogramaAsignadoParticipanteUseCase.execute(
      idUsuario,
    );
  }

  @Post('/usuarios/:id_usuario/pausas-administrativas')
  @AlcancesSesion(AlcanceSesion.COMPLETA)
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async registrarPausaAdministrativa(
    @Param('id_usuario', new ParseUUIDPipe()) idUsuario: string,
    @Body() dto: RegistrarPausaAdministrativaDtoRequest,
    @Req() request: AuthenticatedSessionRequest,
  ): Promise<RegistrarPausaAdministrativaDtoResponse> {
    return this.registrarPausaAdministrativaUseCase.execute(
      idUsuario,
      request.autenticacion.usuario.id_usuario,
      dto,
    );
  }

  @Get('/usuarios/:id_usuario/pausas-administrativas')
  @AlcancesSesion(AlcanceSesion.COMPLETA)
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard)
  async consultarPausasAdministrativas(
    @Param('id_usuario', new ParseUUIDPipe()) idUsuario: string,
  ): Promise<PausaAdministrativaDtoResponse[]> {
    return this.consultarPausasAdministrativasUsuarioUseCase.execute(idUsuario);
  }

  @Patch('/usuarios/:id_usuario/pausas-administrativas/:id_pausa/anular')
  @AlcancesSesion(AlcanceSesion.COMPLETA)
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async anularPausaAdministrativa(
    @Param('id_usuario', new ParseUUIDPipe()) idUsuario: string,
    @Param('id_pausa', new ParseUUIDPipe()) idPausa: string,
  ): Promise<AnularPausaAdministrativaDtoResponse> {
    return this.anularPausaAdministrativaUseCase.execute(idUsuario, idPausa);
  }

  @Delete('/eliminar-unidad-temporal')
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async eliminarUnidadTemporal(
    @Body() dto: EliminarUnidadTemporalDtoRequest,
  ): Promise<EliminarUnidadTemporalDtoResponse> {
    return this.eliminarUnidadTemporalUseCase.execute(dto);
  }

  @Get('/:idCronograma/unidades-temporales/:idUnidadTemporal/contenidos')
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async obtenerContenidos(
    @Param('idCronograma') idCronograma: string,
    @Param('idUnidadTemporal') idUnidadTemporal: string,
  ) {
    return this.cronogramaCalendarioUseCase.execute({
      idCronograma,
      idUnidadTemporal,
    });
  }

  @Get('/contenidos/catalogo')
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async obtenerCatalogoContenidos(): Promise<ContenidosExitentesDtoResponse[]> {
    return this.catalogoContenitosUseCase.execute();
  }

  @Post('/crear-cronograma')
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async crearCronograma(
    @Body() dto: CrearCronogramaDtoRequest,
  ): Promise<CrearCronogramaDtoResponse> {
    return this.crearCronogramaUseCase.execute(dto);
  }

  @Get('/obtener-cronogramas')
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async obtenerCronogramas(): Promise<ObtenerCronogramasDtoResponse[]> {
    return this.obtenerCronogramasUseCase.execute();
  }

  @Get('/obtener-unidades-temporales/:idCronograma')
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async obtenerUnidadesTemporales(
    @Param('idCronograma') idCronograma: string,
  ): Promise<ObtenerUnidadesTemporalesDtoResponse[]> {
    return this.ObtenerUnidadesTemporalesUseCase.execute(idCronograma);
  }

  @Get('/obtener-pausas-administrativas')
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async obtenerPausasAdministrativas(): Promise<
    ConsultarPausasAdministrativasUsuarioDtoResponse[]
  > {
    return this.consultarPausasAdministraivasUseCase.execute();
  }

  @Patch('/usuarios/:id_usuario/asignar-cronograma')
  @Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, RolesGuard, CsrfSessionGuard)
  async asignarCronogramaAUsuario(
    @Param('id_usuario', new ParseUUIDPipe()) idUsuario: string,
    @Body() dto: AsignarCronogramaDtoRequest,
  ): Promise<AsignarCronogramaDtoResponse> {
    return this.asignarCronogramaUsuarioUseCase.execute(idUsuario, dto);
  }
}
