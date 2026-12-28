import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import {
  AuditoriaAdministrativaPort,
  type ActorAuditoria,
} from '../../../../shared/application/ports/auditoria-administrativa.port';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';

export function actorBrisa(req: AuthenticatedSessionRequest): ActorAuditoria {
  return {
    idUsuario: req.autenticacion.usuario.id_usuario,
    idSesionAutenticacion: req.autenticacion.sesion.id_sesion,
    direccionIp: req.ip ?? req.socket.remoteAddress ?? '0.0.0.0',
  };
}

@Injectable()
export class DisenoBrisaGuard implements CanActivate {
  private readonly logger = new Logger(DisenoBrisaGuard.name);
  constructor(private readonly auditoria: AuditoriaAdministrativaPort) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context
      .switchToHttp()
      .getRequest<AuthenticatedSessionRequest>();
    const usuario = req.autenticacion.usuario;
    if (usuario.rol === Rol.ADMINISTRATIVO && usuario.disenoBrisa === true)
      return true;
    try {
      await this.auditoria.registrar({
        actor: actorBrisa(req),
        accion: 'INTENTO_ACCESO_NO_AUTORIZADO',
        recursoAfectado: 'RECURSO_BRISA',
        idRecurso: null,
        idParticipante: null,
        estado: 'DENEGADA',
        detalle: { modulo: 'M-06', motivo: 'SIN_PERMISO_DISENO' },
      });
    } catch {
      this.logger.error(
        'No se pudo registrar el acceso denegado a piezas de Brisa.',
      );
    }
    throw new ForbiddenException('No tiene permisos para gestionar a Brisa.');
  }
}
