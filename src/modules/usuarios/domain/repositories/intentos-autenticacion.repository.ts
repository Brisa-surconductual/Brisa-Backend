import type { Usuario } from '../entities/usuarios.entity';
import type { Sesion } from '../entities/sesiones.entity';
import type { EstadoIntentosAutenticacion } from '../policies/intentos-autenticacion.policy';

export interface IntentoAutenticacionTransaccion {
  ahora: Date;
  correo: EstadoIntentosAutenticacion | null;
  ip: EstadoIntentosAutenticacion | null;
  obtenerAhora(): Promise<Date>;
  buscarUsuario(): Promise<Usuario | null>;
  obtenerConsentimientoVigente(): Promise<string | null>;
  crearSesion(sesion: Sesion): Promise<void>;
  registrarFallos(
    correo: EstadoIntentosAutenticacion,
    ip: EstadoIntentosAutenticacion,
  ): Promise<void>;
  reiniciarCorreo(): Promise<void>;
}

export abstract class IntentosAutenticacionRepository {
  abstract ejecutar<T>(
    correo: string,
    ip: string,
    accion: (tx: IntentoAutenticacionTransaccion) => Promise<T>,
  ): Promise<T>;
  abstract limpiarVencidos(ventanaMs: number): Promise<number>;
}
