import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import { RegistrarAccesoAjenoService } from '../../application/services/registrar-acceso-ajeno.service';

const CAMPOS = ['id_usuario', 'idUsuario'] as const;

/**
 * RF-118: el id_usuario sale siempre de la sesión. Si la petición trae uno
 * distinto en la ruta, la consulta o el cuerpo, se deniega y se registra.
 * Debe ejecutarse después de SessionAuthGuard; al ser un guard, actúa antes de
 * la validación de DTOs, que respondería 400 sin registrar nada.
 *
 * Límite: solo mira el primer nivel. Un identificador anidado, con otro nombre o
 * en multipart no da acceso (la identidad sale de la sesión), pero lo rechaza la
 * validación del DTO y no queda registrado.
 */
@Injectable()
export class RechazarIdUsuarioAjenoGuard implements CanActivate {
  constructor(private readonly accesoAjeno: RegistrarAccesoAjenoService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedSessionRequest>();
    const { usuario, sesion } = request.autenticacion;
    const propio = usuario.id_usuario.toLowerCase();
    const esAjeno = (valor: unknown): boolean =>
      valor !== undefined &&
      (typeof valor !== 'string' || valor.toLowerCase() !== propio);

    const hayAjeno = [request.params, request.query, request.body].some(
      (parte: unknown) =>
        CAMPOS.some((campo) =>
          esAjeno((parte as Record<string, unknown> | undefined)?.[campo]),
        ),
    );
    if (!hayAjeno) return true;

    return this.accesoAjeno.denegar(
      {
        idUsuario: usuario.id_usuario,
        idSesionAutenticacion: sesion.id_sesion,
        direccionIp: request.ip ?? 'desconocida',
      },
      null,
      request.path,
    );
  }
}
