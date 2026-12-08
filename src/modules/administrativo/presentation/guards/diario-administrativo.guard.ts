import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { AlcanceSesion } from '../../../usuarios/domain/enums/alcance-sesion.enum';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import {
  CODIGO_PARTICIPANTE,
  normalizarCodigo,
} from '../../application/dto/permisos-individuales/otorgar-permiso-individual.dto-request';
import { AuditoriaService } from '../../application/services/auditoria.service';
import { AccionAdministrativa } from '../../domain/enums/accion-administrativa.enum';
import { EstadoAccion } from '../../domain/enums/estado-accion.enum';
import { RecursoAuditado } from '../../domain/enums/recurso-auditado.enum';
import { contextoAuditoria } from '../http/contexto-auditoria';

/** Equipo autorizado a leer el diario seudonimizado (RF-48, RF-52). */
const ROLES_DIARIO: readonly Rol[] = [Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI];

@Injectable()
export class DiarioAdministrativoGuard implements CanActivate {
  constructor(private readonly auditoria: AuditoriaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedSessionRequest>();
    const { usuario, sesion } = request.autenticacion;
    if (
      ROLES_DIARIO.includes(usuario.rol) &&
      sesion.alcance_sesion === AlcanceSesion.COMPLETA
    ) {
      return true;
    }

    const codigo = normalizarCodigo({
      value: request.params.codigo_participante,
    });
    await this.auditoria.registrarIntento(
      contextoAuditoria(request),
      {
        accion: AccionAdministrativa.CONSULTA_DIARIO,
        recurso: RecursoAuditado.DIARIO,
        detalle: {
          motivo: 'ACCESO_DENEGADO',
          codigo_participante:
            typeof codigo === 'string' &&
            codigo.length <= 16 &&
            CODIGO_PARTICIPANTE.test(codigo)
              ? codigo
              : null,
        },
      },
      EstadoAccion.DENEGADA,
    );
    throw new ForbiddenException({
      status: 403,
      codigo: 'ACCESO_DENEGADO',
      mensaje: 'No tiene permiso para consultar esta información.',
    });
  }
}
