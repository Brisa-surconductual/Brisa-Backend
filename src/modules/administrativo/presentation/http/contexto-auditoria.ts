import { isIP } from 'node:net';
import type { Request } from 'express';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import type { ModalidadAccesoIndividual } from '../../domain/enums/modalidad-acceso-individual.enum';
import type { ContextoAuditoria } from '../../domain/results/contexto-auditoria';

export const ACCESO_BITACORA = {
  accion: 'ACCESO_MODULO',
  recurso: 'BITACORA_AUDITORIA',
} as const;

/** Petición que ya pasó por `PermisoIndividualGuard`. */
export interface ConModalidadAcceso {
  modalidadAcceso?: ModalidadAccesoIndividual;
}

export function contextoAuditoria(
  request: Request &
    Partial<Pick<AuthenticatedSessionRequest, 'autenticacion'>> &
    ConModalidadAcceso,
  autenticacion = request.autenticacion,
): ContextoAuditoria {
  const ip = request.ip ?? request.socket.remoteAddress;
  return {
    idUsuario: autenticacion?.usuario.id_usuario ?? null,
    idSesion: autenticacion?.sesion.id_sesion ?? null,
    direccionIp: ip && isIP(ip) ? ip : 'DESCONOCIDA',
    ...(request.modalidadAcceso && {
      modalidadAcceso: request.modalidadAcceso,
    }),
  };
}
