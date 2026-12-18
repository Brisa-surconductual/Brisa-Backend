import { SolicitudRecuperacion } from '../entities/solicitud-recuperacion.entity';
import type { SolicitudRecuperacionTransaccion } from './solicitud-recuperacion-transaccion';

export abstract class RecuperacionRepository {
  abstract actualizar(solicitud: SolicitudRecuperacion): Promise<void>;
  abstract buscarPorCodigo(
    codigo: string,
  ): Promise<SolicitudRecuperacion | null>;
  abstract ejecutarSolicitud<T>(
    correo: string,
    ejecutar: (tx: SolicitudRecuperacionTransaccion) => Promise<T>,
  ): Promise<T>;
  abstract expirarCodigosVencidos(): Promise<number>;
}
