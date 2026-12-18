import type { SolicitudRecuperacion } from '../entities/solicitud-recuperacion.entity';
import type { EstadoCuenta } from '../enums/estado-cuenta';

export interface RestablecimientoRecuperacionTransaccion {
  readonly ahora: Date;
  readonly estadoCuenta: EstadoCuenta;
  readonly solicitud: SolicitudRecuperacion | null;
  registrarFallo(solicitud: SolicitudRecuperacion): Promise<void>;
  guardarRestablecimiento(
    solicitud: SolicitudRecuperacion,
    contrasenaHash: string,
  ): Promise<void>;
}
