import {
  Body,
  Controller,
  Header,
  HttpCode,
  Post,
  Req,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Roles } from '../../../../shared/presentation/decorators/roles.decorator';
import { RolesGuard } from '../../../../shared/presentation/guards/role-guard';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import { CsrfSessionGuard } from '../../../usuarios/presentation/guards/csrf-session.guard';
import { SessionAuthGuard } from '../../../usuarios/presentation/guards/session-auth.guard';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import { ConfiguracionPush } from '../../application/ports/configuracion-push';
import {
  EndpointSuscripcionDtoRequest,
  RegistrarSuscripcionDtoRequest,
} from '../../application/dto/suscripcion-push.dto-request';
import { EnviarNotificacionPushUseCase } from '../../application/use-cases/enviar-notificacion-push.use-case';
import {
  EliminarSuscripcionPushUseCase,
  RegistrarSuscripcionPushUseCase,
  VerificarSuscripcionPushUseCase,
} from '../../application/use-cases/gestionar-suscripciones-push.use-case';
import { NotificacionesError } from '../../domain/push.types';
import { NotificacionesFilter } from '../filters/notificaciones.filter';

const TTL_PRUEBA_SEGUNDOS = 300;

@Controller('notificaciones')
/** RF-94: el equipo (ADMINISTRATIVO y COORDINADOR_PSI) también registra sus dispositivos. */
@Roles(Rol.ESTUDIANTE, Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI)
@UseGuards(SessionAuthGuard, RolesGuard, CsrfSessionGuard)
@UseFilters(NotificacionesFilter)
export class SuscripcionesPushController {
  constructor(
    private readonly registrar: RegistrarSuscripcionPushUseCase,
    private readonly eliminar: EliminarSuscripcionPushUseCase,
    private readonly verificar: VerificarSuscripcionPushUseCase,
    private readonly enviar: EnviarNotificacionPushUseCase,
    private readonly configuracion: ConfiguracionPush,
  ) {}

  /** Registra o renueva la suscripción de este dispositivo. */
  @Post('suscripciones')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async registrarSuscripcion(
    @Req() request: AuthenticatedSessionRequest,
    @Body() body: RegistrarSuscripcionDtoRequest,
  ) {
    await this.registrar.execute({
      idUsuario: request.autenticacion.sesion.id_usuario,
      endpoint: body.endpoint,
      p256dh: body.keys.p256dh,
      auth: body.keys.auth,
      endpointAnterior: body.endpoint_anterior,
      agenteUsuario: request.header('user-agent') ?? null,
    });
    return { suscrita: true };
  }

  /** ¿Este dispositivo sigue suscrito? Se llama al abrir la app. */
  @Post('suscripciones/verificar')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async verificarSuscripcion(
    @Req() request: AuthenticatedSessionRequest,
    @Body() body: EndpointSuscripcionDtoRequest,
  ) {
    const suscrita = await this.verificar.execute(
      request.autenticacion.sesion.id_usuario,
      body.endpoint,
    );
    return { suscrita };
  }

  /** Baja de la suscripción: permiso revocado o cierre de sesión. */
  @Post('suscripciones/baja')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async bajaSuscripcion(
    @Req() request: AuthenticatedSessionRequest,
    @Body() body: EndpointSuscripcionDtoRequest,
  ): Promise<void> {
    await this.eliminar.execute(
      request.autenticacion.sesion.id_usuario,
      body.endpoint,
    );
  }

  /** Solo desarrollo: envía una notificación de prueba al propio usuario. */
  @Post('prueba')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async prueba(@Req() request: AuthenticatedSessionRequest) {
    if (!this.configuracion.rutaPruebaHabilitada()) {
      throw new NotificacionesError(
        'NOTIFICACIONES_RUTA_NO_DISPONIBLE',
        'Ruta no disponible.',
      );
    }
    return await this.enviar.execute({
      idNotificacion: randomUUID(),
      idUsuario: request.autenticacion.sesion.id_usuario,
      payload: {
        cuerpo: 'Notificación de prueba.',
        destino: 'DIARIO',
      },
      ttlSegundos: TTL_PRUEBA_SEGUNDOS,
    });
  }
}
