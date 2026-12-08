import { NodoConversacional } from '../entities/flujo/nodo-conversacional.entity';

/**
 * RF-24 / RF-22: si el día de la unidad de un nodo ya se abrió para el
 * estudiante. `fechaHabilitacion` es cuándo se abre (null si ya está abierto).
 */
export interface HabilitacionNodoChat {
  readonly habilitado: boolean;
  readonly fechaHabilitacion: Date | null;
}

export abstract class HabilitacionNodoChatRepository {
  abstract consultar(
    idUsuario: string,
    nodo: NodoConversacional,
  ): Promise<HabilitacionNodoChat>;
}
