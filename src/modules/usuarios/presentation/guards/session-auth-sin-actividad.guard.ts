import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { AuthenticatedSessionRequest } from '../http/authenticated-session-request';
import { SessionAuthGuard } from './session-auth.guard';

@Injectable()
export class SessionAuthSinActividadGuard implements CanActivate {
  constructor(private readonly sesion: SessionAuthGuard) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedSessionRequest>();
    request.autenticacion =
      await this.sesion.verificarSinRegistrarActividad(request);
    return true;
  }
}
