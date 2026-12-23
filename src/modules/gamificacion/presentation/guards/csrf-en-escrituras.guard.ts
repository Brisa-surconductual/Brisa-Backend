import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { CsrfSessionGuard } from '../../../usuarios/presentation/guards/csrf-session.guard';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';

const LECTURAS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * La sesión viaja en una cookie: toda escritura de M-06 exige el token CSRF.
 * Va en el decorador de acceso para que una ruta nueva no pueda olvidarlo.
 */
@Injectable()
export class CsrfEnEscriturasGuard implements CanActivate {
  constructor(private readonly csrf: CsrfSessionGuard) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { method } = context
      .switchToHttp()
      .getRequest<AuthenticatedSessionRequest>();
    return LECTURAS.has(method) ? true : this.csrf.canActivate(context);
  }
}
