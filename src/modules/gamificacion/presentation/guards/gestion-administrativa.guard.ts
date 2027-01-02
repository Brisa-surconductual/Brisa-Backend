import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { AuditoriaAdministrativaPort } from '../../../../shared/application/ports/auditoria-administrativa.port';
import { RolesGuard } from '../../../../shared/presentation/guards/role-guard';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import { actorBrisa } from './diseno-brisa.guard';

@Injectable()
abstract class GestionAdministrativaGuard implements CanActivate {
  protected abstract readonly recurso: string;
  protected abstract readonly mensaje: string;
  private readonly logger = new Logger(this.constructor.name);
  constructor(
    private readonly roles: RolesGuard,
    private readonly auditoria: AuditoriaAdministrativaPort,
  ) {}

  async canActivate(context: ExecutionContext) {
    const req = context
      .switchToHttp()
      .getRequest<AuthenticatedSessionRequest>();
    try {
      if (
        req.autenticacion.usuario.disenoBrisa == null &&
        this.roles.canActivate(context)
      )
        return true;
    } catch (error) {
      if (!(error instanceof ForbiddenException)) throw error;
    }
    try {
      await this.auditoria.registrar({
        actor: actorBrisa(req),
        accion: 'INTENTO_ACCESO_NO_AUTORIZADO',
        recursoAfectado: this.recurso,
        idRecurso: null,
        idParticipante: null,
        estado: 'DENEGADA',
        detalle: { modulo: 'M-06', metodo: req.method },
      });
    } catch {
      this.logger.error(
        'No fue posible auditar el acceso denegado a ' + this.recurso,
      );
    }
    throw new ForbiddenException(this.mensaje);
  }
}

@Injectable()
export class GestionMapeoGuard extends GestionAdministrativaGuard {
  protected readonly recurso = 'MAPEO_NARRATIVO';
  protected readonly mensaje =
    'No cuenta con los permisos necesarios para modificar la configuración del mapeo narrativo.';
}

@Injectable()
export class GestionLogrosGuard extends GestionAdministrativaGuard {
  protected readonly recurso = 'LOGRO_NARRATIVO';
  protected readonly mensaje =
    'No tiene permisos para gestionar logros narrativos.';
}
