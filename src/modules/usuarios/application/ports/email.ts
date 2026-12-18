import type { EstadoCuenta } from '../../domain/enums/estado-cuenta';

export type MotivoRecuperacionNoDisponible =
  EstadoCuenta.BLOQUEADA | EstadoCuenta.INACTIVA;

export abstract class EmailService {
  abstract enviarRecuperacionNoDisponible(
    correo: string,
    estado: MotivoRecuperacionNoDisponible,
  ): Promise<void>;
  abstract enviarRecuperacionContrasena(
    correo: string,
    token: string,
  ): Promise<void>;
}
