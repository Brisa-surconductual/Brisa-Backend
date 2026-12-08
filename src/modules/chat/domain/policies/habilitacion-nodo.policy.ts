import { NodoConversacional } from '../entities/flujo/nodo-conversacional.entity';
import { HabilitacionNodoChat } from '../repositories/habilitacion-nodo-chat.repository';

/** RF-24 / RF-22: disponibilidad de un nodo para el estudiante hoy. */
export interface DisponibilidadNodo {
  readonly habilitado: boolean;
  readonly habilitaAprox: Date | null;
}

export const NODO_DISPONIBLE: DisponibilidadNodo = Object.freeze({
  habilitado: true,
  habilitaAprox: null,
});

/**
 * Un nodo sin día de la unidad (SOS, flujos anteriores) no tiene regla
 * temporal: avanza libre. Con día, se habilita cuando ese día se abre. El
 * contenido del nodo no bloquea.
 */
export function requiereHabilitacion(nodo: NodoConversacional): boolean {
  return nodo.diaUnidad !== null;
}

export function disponibilidadDesde(
  habilitacion: HabilitacionNodoChat,
): DisponibilidadNodo {
  return habilitacion.habilitado
    ? NODO_DISPONIBLE
    : { habilitado: false, habilitaAprox: habilitacion.fechaHabilitacion };
}
