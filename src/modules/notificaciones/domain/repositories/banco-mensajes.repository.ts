import type {
  EstadoMensaje,
  MensajeBanco,
  MomentoEntrega,
  TipoMensaje,
} from '../mensajes.types';

export interface FiltroMensajes {
  tipo?: TipoMensaje;
  estado?: EstadoMensaje;
  offset: number;
  limit: number;
}

export interface CambioMensaje {
  tipo: TipoMensaje;
  contenido: string;
  estado: EstadoMensaje;
  momentos: MomentoEntrega[];
  validadoEn: Date | null;
}

export interface ListaTerminos {
  terminos: string[];
  actualizadoEn: Date;
}

export abstract class BancoMensajesRepository {
  abstract listar(
    filtro: FiltroMensajes,
  ): Promise<{ items: MensajeBanco[]; total: number }>;

  abstract crear(actor: string, nuevo: CambioMensaje): Promise<MensajeBanco>;

  /**
   * Bloquea el mensaje y la lista de términos; `decidir` corre dentro de la
   * transacción y, si lanza, no se cambia nada. Devuelve null si no existe.
   */
  abstract modificar(
    actor: string,
    id: string,
    decidir: (actual: MensajeBanco, terminos: string[] | null) => CambioMensaje,
  ): Promise<MensajeBanco | null>;

  abstract obtenerTerminos(): Promise<ListaTerminos | null>;

  /** Reemplaza la lista y devuelve la anterior y los activos, todo junto. */
  abstract reemplazarTerminos(
    actor: string,
    terminos: string[],
  ): Promise<{
    anteriores: string[];
    actualizadoEn: Date;
    activos: MensajeBanco[];
  }>;
}
