import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { UsuarioRepository } from '../../domain/repositories/user.repository';
import { SesionRepository } from '../../domain/repositories/sesion.repository';
import { SesionNoActivaException } from '../../domain/exeption/sesion-no-activa.exception';
import { SessionConfig } from '../../application/ports/session-config';
import { SessionCookieConfig } from '../../application/ports/session-cookie-config';
import { SessionTokenHasher } from '../../application/ports/session-token-hasher';
import { EstadoCuenta } from '../../domain/enums/estado-cuenta';
import { Rol } from '../../domain/enums/rol.enum';
import { AuthenticatedSessionRequest } from '../http/authenticated-session-request';
import type { Request } from 'express';
import { DISENO_BRISA } from '../decorators/permitir-diseno-brisa.decorator';

@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(
    private readonly sesionRepository: SesionRepository,
    private readonly usuarioRepository: UsuarioRepository,
    private readonly sessionConfig: SessionConfig,
    private readonly cookieConfig: SessionCookieConfig,
    private readonly sessionTokenHasher: SessionTokenHasher,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedSessionRequest>();
    const { sesion, usuario, ahora } = await this.validarSesion(request, true);
    if (usuario.disenoBrisa != null &&
      !Reflect.getMetadata(DISENO_BRISA, context.getHandler()) &&
      !Reflect.getMetadata(DISENO_BRISA, context.getClass())) {
      throw new ForbiddenException('La cuenta de diseño solo puede gestionar piezas de Brisa.');
    }
    const actualizada = await this.sesionRepository.registrarActividad(
      sesion.id_sesion,
      ahora,
      sesion.estado_aplicacion,
    );
    if (!actualizada) {
      throw new SesionNoActivaException();
    }

    request.autenticacion = { sesion, usuario };
    return true;
  }

  async verificarSinRegistrarActividad(
    request: Request,
  ): Promise<AuthenticatedSessionRequest['autenticacion']> {
    const { sesion, usuario } = await this.validarSesion(request, false);
    if (usuario.disenoBrisa != null) throw new ForbiddenException('Acceso restringido a Diseño.');
    return { sesion, usuario };
  }

  private async validarSesion(request: Request, cerrarSiExpirada: boolean) {
    const token = this.obtenerToken(request);
    const tokenHash = await this.sessionTokenHasher.hash(token);
    const sesion =
      await this.sesionRepository.buscarActivaPorTokenHash(tokenHash);

    if (!sesion || !sesion.csrf_token_hash) {
      throw new SesionNoActivaException();
    }

    const ahora = new Date();
    const motivoExpiracion = sesion.obtenerMotivoExpiracion(
      ahora,
      this.sessionConfig.obtenerLimiteSegundoPlanoMinutos(),
    );

    if (motivoExpiracion !== null) {
      if (cerrarSiExpirada) {
        await this.sesionRepository.cerrarActiva(
          sesion.id_sesion,
          ahora,
          motivoExpiracion,
        );
      }
      throw new SesionNoActivaException();
    }

    const usuario = await this.usuarioRepository.buscarPorId(sesion.id_usuario);
    if (!usuario || usuario.estadoCuenta !== EstadoCuenta.ACTIVA) {
      throw new SesionNoActivaException();
    }

    const rol = String(usuario.rol);
    if (!(Object.values(Rol) as string[]).includes(rol)) {
      throw new InternalServerErrorException(
        'Error en la configuración de roles del usuario. Contacte al administrador del sistema.',
      );
    }

    return { sesion, usuario, ahora };
  }

  private obtenerToken(request: Request): string {
    const nombreCookie = this.cookieConfig.obtenerNombreCookie();
    const token = request.cookies?.[nombreCookie] as unknown;

    if (typeof token !== 'string' || token.length === 0) {
      throw new SesionNoActivaException();
    }

    return token;
  }
}
