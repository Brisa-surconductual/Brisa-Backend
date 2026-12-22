import type { MomentoEntrega, TipoMensaje } from '../mensajes.types';
import type { SegmentoFranja } from '../parametros.types';

export interface MensajeCandidato {
  idMensaje: string;
  texto: string;
  momento: MomentoEntrega;
}

/** Lecturas mínimas de RF-84 y RF-95 necesarias para seleccionar un mensaje. */
export abstract class SeleccionMensajesRepository {
  abstract candidatos(
    tipo: TipoMensaje,
    momento: SegmentoFranja,
    finDeSemana: boolean,
  ): Promise<MensajeCandidato[]>;

  abstract entregadosEntre(
    idUsuario: string,
    desde: Date,
    hasta: Date,
  ): Promise<string[]>;
}
