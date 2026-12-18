import type { SolicitudRecuperacion } from '../entities/solicitud-recuperacion.entity';
import type { EstadoCuenta } from '../enums/estado-cuenta';
import type { IntentoRecuperacion } from '../policies/solicitud-recuperacion.policy';

export interface SolicitudRecuperacionTransaccion {
  readonly ahora: Date;
  readonly cuenta: {
    idUsuario: string;
    correo: string;
    estado: EstadoCuenta;
  } | null;
  readonly intentos: readonly IntentoRecuperacion[];
  registrarSinCodigo(direccionIp: string): Promise<void>;
  invalidarCodigos(): Promise<void>;
  guardarCodigo(solicitud: SolicitudRecuperacion): Promise<boolean>;
}
