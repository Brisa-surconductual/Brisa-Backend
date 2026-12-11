import type { NuevaSuscripcionPush, SuscripcionPush } from '../push.types';

export abstract class SuscripcionesPushRepository {
  /** Inserta o actualiza por endpoint (un mismo dispositivo pasa al usuario actual). */
  abstract guardar(suscripcion: NuevaSuscripcionPush): Promise<void>;

  /** Borra solo si la suscripción pertenece al usuario. */
  abstract eliminarDeUsuario(
    idUsuario: string,
    endpoint: string,
  ): Promise<void>;

  /** Borra por endpoint sin importar el usuario (el servicio push la dio de baja). */
  abstract eliminarPorEndpoint(endpoint: string): Promise<void>;

  /** Marca la suscripción como vista hoy. Devuelve si existe para ese usuario. */
  abstract verificar(idUsuario: string, endpoint: string): Promise<boolean>;

  abstract listarDeUsuario(idUsuario: string): Promise<SuscripcionPush[]>;
}
