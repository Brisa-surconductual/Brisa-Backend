import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { DemasiadosIntentosException } from '../../domain/exeption/control-intentos-autenticacion.exception';
import type { AuthenticatedSessionRequest } from '../http/authenticated-session-request';
import { IniciarSesionUseCase } from '../../application/use-cases/iniciar-sesion.use-case';
import { CerrarSesionUseCase } from '../../application/use-cases/cerrar-sesion.use-case';
import { RegistrarActividadSesionUseCase } from '../../application/use-cases/registrar-actividad-sesion.use-case';
import { RenovarCsrfSesionUseCase } from '../../application/use-cases/renovar-csrf-sesion.use-case';
import { IniciarSesionDtoRequest } from '../../application/dto/iniciar-sesion.dto-request';
import { IniciarSesionDtoResponse } from '../../application/dto/iniciar-sesion.dto-response';
import { CerrarSesionDtoResponse } from '../../application/dto/cerrar-sesion.dto-response';
import { RegistrarActividadSesionDtoRequest } from '../../application/dto/registrar-actividad-sesion.dto-request';
import { RegistrarActividadSesionDtoResponse } from '../../application/dto/registrar-actividad-sesion.dto-response';
import { SesionActualDtoResponse } from '../../application/dto/sesion-actual.dto-response';
import { SessionCookieConfig } from '../../application/ports/session-cookie-config';
import { SessionAuthGuard } from '../guards/session-auth.guard';
import { PermitirDisenoBrisa } from '../decorators/permitir-diseno-brisa.decorator';
import { CsrfSessionGuard } from '../guards/csrf-session.guard';
import { SessionScopeGuard } from '../guards/session-scope.guard';
import { AlcancesSesion } from '../decorators/alcances-sesion.decorator';
import { AlcanceSesion } from '../../domain/enums/alcance-sesion.enum';
import { EstadoRegistroSesionService } from '../../application/services/estado-registro-sesion.service';
import { ActualizarConsentimientoUseCase } from '../../application/use-cases/actualizar-consentimeinto.use-case';
import { ActualizacionConsentimientoDtoRequest } from '../../application/dto/actualizar-consentimiento.dto-request';
import { ActualizacionConsentimientoDtoResponse } from '../../application/dto/actualizar-consentimiento.dto-response';
import { SinAuditoriaGeneral } from '../../../../shared/presentation/decorators/sin-auditoria-general.decorator';
import { Roles } from '../../../../shared/presentation/decorators/roles.decorator';
import { RolesGuard } from '../../../../shared/presentation/guards/role-guard';
import { Rol } from '../../domain/enums/rol.enum';

@Controller('/usuarios')
export class SesionesController {
  constructor(
    private readonly iniciarSesionUseCase: IniciarSesionUseCase,
    private readonly cerrarSesionUseCase: CerrarSesionUseCase,
    private readonly registrarActividadSesionUseCase: RegistrarActividadSesionUseCase,
    private readonly renovarCsrfSesionUseCase: RenovarCsrfSesionUseCase,
    private readonly cookieConfig: SessionCookieConfig,
    private readonly actualizarConsentimientoUseCase: ActualizarConsentimientoUseCase,
    private readonly estadoRegistroSesion: EstadoRegistroSesionService,
  ) {}

  @Post('/iniciar-sesion')
  @HttpCode(HttpStatus.OK)
  async iniciarSesion(
    @Body() dto: IniciarSesionDtoRequest,
    @Res({ passthrough: true }) response: Response,
    @Req() request: Request,
  ): Promise<IniciarSesionDtoResponse> {
    this.aplicarNoStore(response);
    const resultado = await this.iniciarSesionUseCase
      .execute(dto, request.ip ?? request.socket.remoteAddress ?? '')
      .catch((error: unknown) => {
        if (error instanceof DemasiadosIntentosException) {
          response.setHeader('Retry-After', String(error.reintentarEnSegundos));
        }
        throw error;
      });
    response.cookie(
      this.cookieConfig.obtenerNombreCookie(),
      resultado.tokenSesion,
      this.cookieConfig.obtenerOpcionesCookie(),
    );

    return resultado.respuesta;
  }

  @Post('/cerrar-sesion')
  @PermitirDisenoBrisa()
  @HttpCode(HttpStatus.OK)
  @AlcancesSesion(AlcanceSesion.LIMITADA, AlcanceSesion.COMPLETA)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, CsrfSessionGuard)
  async cerrarSesion(
    @Req() request: AuthenticatedSessionRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<CerrarSesionDtoResponse> {
    const resultado = await this.cerrarSesionUseCase.execute(
      request.autenticacion.sesion.id_sesion,
    );
    response.clearCookie(
      this.cookieConfig.obtenerNombreCookie(),
      this.obtenerOpcionesCookie(),
    );
    this.aplicarNoStore(response);

    return resultado;
  }

  // Latido de la sesión: es técnico, no una acción del usuario (RF-123).
  @SinAuditoriaGeneral()
  @Post('/sesion/actividad')
  @PermitirDisenoBrisa()
  @HttpCode(HttpStatus.OK)
  @AlcancesSesion(AlcanceSesion.LIMITADA, AlcanceSesion.COMPLETA)
  @UseGuards(SessionAuthGuard, SessionScopeGuard, CsrfSessionGuard)
  async registrarActividad(
    @Req() request: AuthenticatedSessionRequest,
    @Body() dto: RegistrarActividadSesionDtoRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<RegistrarActividadSesionDtoResponse> {
    this.aplicarNoStore(response);
    return this.registrarActividadSesionUseCase.execute(
      request.autenticacion.sesion.id_sesion,
      dto,
    );
  }

  @Get('/sesion/actual')
  @PermitirDisenoBrisa()
  @AlcancesSesion(AlcanceSesion.LIMITADA, AlcanceSesion.COMPLETA)
  @UseGuards(SessionAuthGuard, SessionScopeGuard)
  async obtenerSesionActual(
    @Req() request: AuthenticatedSessionRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SesionActualDtoResponse> {
    const { sesion, usuario } = request.autenticacion;
    const estadoRegistro = await this.estadoRegistroSesion.resolver(usuario);
    const csrfToken = await this.renovarCsrfSesionUseCase.execute(
      sesion.id_sesion,
    );
    this.aplicarNoStore(response);

    return SesionActualDtoResponse.crear({
      idUsuario: usuario.id_usuario,
      correoElectronico: usuario.correo.value,
      alcance: sesion.alcance_sesion,
      estadoRegistro,
      rol: String(usuario.rol),
      csrfToken,
      limiteInactividadMinutos: sesion.limite_inactividad_minutos,
    });
  }

  private obtenerOpcionesCookie(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.cookieConfig.esSegura(),
      sameSite: this.cookieConfig.obtenerSameSite(),
      path: '/',
    };
  }

  private aplicarNoStore(response: Response): void {
    response.setHeader('Cache-Control', 'no-store, max-age=0');
    response.setHeader('Pragma', 'no-cache');
  }

  @Post('/actualizar-consentimiento')
  @HttpCode(HttpStatus.OK)
  @Roles(Rol.ESTUDIANTE)
  @AlcancesSesion(AlcanceSesion.LIMITADA, AlcanceSesion.COMPLETA)
  @UseGuards(SessionAuthGuard, RolesGuard, SessionScopeGuard, CsrfSessionGuard)
  @UsePipes(new ValidationPipe({ whitelist: true }))
  async actualizarConsentimiento(
    @Req() request: AuthenticatedSessionRequest,
    @Body() dto: ActualizacionConsentimientoDtoRequest,
  ): Promise<ActualizacionConsentimientoDtoResponse> {
    const idUsuario = request.autenticacion.sesion.id_usuario;
    if (dto.idUsuario.toLowerCase() !== idUsuario) {
      throw new ForbiddenException(
        'Solo puedes actualizar tu propio consentimiento.',
      );
    }
    return this.actualizarConsentimientoUseCase.execute(
      idUsuario,
      dto.idConsentimeinto,
    );
  }
}
