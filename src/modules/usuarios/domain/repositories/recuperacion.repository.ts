import type { SolicitudRecuperacionTransaccion } from './solicitud-recuperacion-transaccion';
import type { RestablecimientoRecuperacionTransaccion } from './restablecimiento-recuperacion-transaccion';

export abstract class RecuperacionRepository {
  abstract ejecutarRestablecimiento(
    correo: string,
    ejecutar: (tx: RestablecimientoRecuperacionTransaccion) => Promise<boolean>,
  ): Promise<boolean>;
  abstract ejecutarSolicitud<T>(
    correo: string,
    ejecutar: (tx: SolicitudRecuperacionTransaccion) => Promise<T>,
  ): Promise<T>;
  abstract expirarCodigosVencidos(): Promise<number>;
}
