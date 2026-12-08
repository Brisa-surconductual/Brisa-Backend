import { Cronograma } from '../entities/cronograma.entity';

/** Conversaciones del chat ligadas a una unidad temporal. */
export interface FlujosUnidad {
  publicado: boolean;
  /** Mayor día usado por los nodos de sus flujos en borrador o publicados. */
  ultimoDia: number;
  /** Mayor día usado por los nodos de su flujo publicado. */
  ultimoDiaPublicado: number;
}

export const SIN_FLUJOS: FlujosUnidad = Object.freeze({
  publicado: false,
  ultimoDia: 0,
  ultimoDiaPublicado: 0,
});

export interface EstructuraActivacionCronograma {
  cronograma: Cronograma;
  unidades: {
    id_unidad_temporal: string;
    nombre_unidad: string;
    orden_unidad: number;
    fecha_inicio: Date;
    fecha_fin: Date;
    flujos: FlujosUnidad;
    contenidos_cronograma: {
      contenidos: {
        nombre_contenido: string;
        recursos_contenido: {
          recursos_modulos_destino: { modulos_sistema: { activo: boolean } }[];
        }[];
      };
      orden_contenido: number | null;
      fecha_inicio_disponibilidad: Date | null;
      fecha_fin_disponibilidad: Date | null;
    }[];
  }[];
}

export abstract class ActivacionCronogramaRepository {
  // La lectura, validación y activación comparten una transacción.
  abstract activar(
    idCronograma: string,
    validar: (estructura: EstructuraActivacionCronograma) => void,
  ): Promise<Cronograma>;
}
