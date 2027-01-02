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
export class GestionMapeoGuard implements CanActivate {
  private readonly logger = new Logger(GestionMapeoGuard.name);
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
        recursoAfectado: 'MAPEO_NARRATIVO',
        idRecurso: null,
        idParticipante: null,
        estado: 'DENEGADA',
        detalle: { modulo: 'M-06', metodo: req.method },
      });
    } catch {
      this.logger.error(
        'No fue posible auditar el acceso denegado al mapeo narrativo.',
      );
    }
    throw new ForbiddenException(
      'No cuenta con los permisos necesarios para modificar la configuración del mapeo narrativo.',
    );
  }
}
