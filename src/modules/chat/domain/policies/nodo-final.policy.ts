import { NodoConversacional } from '../entities/flujo/nodo-conversacional.entity';
import {
  NodoFinalConCapturaException,
  NodoFinalConEntradaException,
  NodoFinalConSalidasException,
  NodoInicialYFinalException,
} from '../exceptions';
import { validarCapturaPerfilNodo } from './dimension-captura-perfil';

type NodoEvaluado = Pick<
  NodoConversacional,
  'esNodoInicial' | 'esNodoFinal' | 'contenido'
>;

/**
 * RF-25: reglas del nodo final. Cierra la terapia, así que no abre el flujo,
 * no espera respuesta, no captura perfil y no tiene transiciones de salida.
 * La unicidad por flujo la garantiza el índice `uq_nodo_final_por_flujo`.
 */
export class NodoFinalPolicy {
  validar(nodo: NodoEvaluado, tieneSalidas: boolean): void {
    validarCapturaPerfilNodo(nodo.contenido);
    if (!nodo.esNodoFinal) return;
    if (nodo.esNodoInicial) throw new NodoInicialYFinalException();
    const entrada = nodo.contenido.entrada;
    if (entrada !== undefined && entrada !== null)
      throw new NodoFinalConEntradaException();
    if (validarCapturaPerfilNodo(nodo.contenido) !== null)
      throw new NodoFinalConCapturaException();
    if (tieneSalidas) throw new NodoFinalConSalidasException();
  }
}

/** Los flujos con nodo final marcado usan las reglas nuevas; los demás son legado. */
export function flujoUsaNodoFinal(
  nodos: readonly Pick<NodoConversacional, 'esNodoFinal'>[],
): boolean {
  return nodos.some((nodo) => nodo.esNodoFinal);
}

/**
 * RF-25: un nodo sin respuesta (CONTINUAR) y sin transiciones explícitas avanza
 * al siguiente nodo por día de la unidad y, dentro del día, por `orden`. Solo
 * aplica en flujos con nodo final, para no cambiar el comportamiento de los
 * flujos legado ya publicados.
 */
export function siguienteNodoPorOrden<
  T extends Pick<
    NodoConversacional,
    'idNodo' | 'orden' | 'esNodoFinal' | 'diaUnidad'
  >,
>(nodos: readonly T[], nodo: T): T | null {
  if (!flujoUsaNodoFinal(nodos) || nodo.esNodoFinal || nodo.orden === null)
    return null;
  return nodos.reduce<T | null>((mejor, candidato) => {
    if (candidato.orden === null || compararPosicion(candidato, nodo) <= 0)
      return mejor;
    return mejor === null || compararPosicion(candidato, mejor) < 0
      ? candidato
      : mejor;
  }, null);
}

type Posicion = Pick<NodoConversacional, 'orden' | 'diaUnidad'>;

/** Los nodos sin día van primero, como en los flujos sin unidad temporal. */
function compararPosicion(a: Posicion, b: Posicion): number {
  return (
    (a.diaUnidad ?? 0) - (b.diaUnidad ?? 0) || (a.orden ?? 0) - (b.orden ?? 0)
  );
}
