import {
  Controller,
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
import { Roles } from '../../../../shared/presentation/decorators/roles.decorator';
import { RolesGuard } from '../../../../shared/presentation/guards/role-guard';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import { CsrfSessionGuard } from '../../../usuarios/presentation/guards/csrf-session.guard';
import { SessionAuthGuard } from '../../../usuarios/presentation/guards/session-auth.guard';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import { ConsultarHistorialPropioUseCase } from '../../application/use-cases/consultar-historial-propio.use-case';
import { MarcarNotificacionLeidaUseCase } from '../../application/use-cases/marcar-notificacion-leida.use-case';
import type { NotificacionHistorial } from '../../domain/entities/notificacion-historial.entity';
import { HistorialNotificacionesFilter } from '../filters/historial-notificaciones.filter';
import { ConsultarHistorialDtoRequest } from '../../application/dto/historial/consultar-historial.dto-request';

const LIMITE_POR_DEFECTO = 20;

/** Vista del aviso para su destinatario: sin id de usuario, evento ni métricas internas. */
function aRespuesta(n: NotificacionHistorial) {
  return {
    id_notificacion: n.idNotificacion,
    tipo_mensaje: n.tipoMensaje,
    texto: n.texto,
    destino: n.destino,
    estado_entrega: n.estadoEntrega,
    creado_en: n.creadoEn.toISOString(),
    leida_en: n.leidaEn?.toISOString() ?? null,
  };
}

/** RF-95: cada usuario, estudiante o del equipo, solo ve sus propios avisos. */
@Controller('notificaciones/historial')
@Roles(Rol.ESTUDIANTE, Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
@UseFilters(HistorialNotificacionesFilter)
export class HistorialNotificacionesController {
  constructor(
    private readonly consultar: ConsultarHistorialPropioUseCase,
    private readonly marcarLeida: MarcarNotificacionLeidaUseCase,
  ) {}

  @Get()
  @UseGuards(SessionAuthGuard, RolesGuard)
  @Header('Cache-Control', 'no-store')
  async listar(
    @Req() request: AuthenticatedSessionRequest,
    @Query() query: ConsultarHistorialDtoRequest,
  ) {
    const limit = query.limit ?? LIMITE_POR_DEFECTO;
    const offset = query.offset ?? 0;
    const pagina = await this.consultar.execute(
      request.autenticacion.sesion.id_usuario,
      limit,
      offset,
    );
    return {
      items: pagina.items.map(aRespuesta),
      total: pagina.total,
      offset,
      limit,
    };
  }

  /** Guarda «leída en la campanita» una sola vez; repetir la llamada no la cambia. */
  @Post(':id_notificacion/leida')
  @UseGuards(SessionAuthGuard, RolesGuard, CsrfSessionGuard)
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async leida(
    @Req() request: AuthenticatedSessionRequest,
    @Param('id_notificacion', new ParseUUIDPipe()) idNotificacion: string,
  ) {
    const n = await this.marcarLeida.execute(
      request.autenticacion.sesion.id_usuario,
      idNotificacion,
    );
    return aRespuesta(n);
  }
}
