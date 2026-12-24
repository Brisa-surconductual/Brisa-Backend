import type { FaseNarrativa } from '../enums/fase-narrativa.enum';

/** Un capítulo con los hechos de los que depende su estado. */
export interface CapituloConUso {
  readonly idCapitulo: string;
  readonly fase: FaseNarrativa;
  readonly ordenCapitulo: number;
  /** Algún estudiante ya lo completó. */
  readonly completado: boolean;
  /** Cronogramas con una semana asignada a este capítulo. */
  readonly idsCronograma: string[];
}

export interface PosicionCapitulo {
  readonly fase: FaseNarrativa;
  readonly ordenCapitulo: number;
}

export interface NuevoOrden {
  readonly idCapitulo: string;
  readonly ordenCapitulo: number;
}

export abstract class CapituloRepository {
  /** Ordenados por fase (INICIO, DESARROLLO, CIERRE) y orden. */
  abstract listar(): Promise<CapituloConUso[]>;
  abstract buscar(idCapitulo: string): Promise<CapituloConUso | null>;
  abstract crear(posicion: PosicionCapitulo): Promise<CapituloConUso>;
  abstract actualizar(
    idCapitulo: string,
    cambios: Partial<PosicionCapitulo>,
  ): Promise<CapituloConUso>;
  abstract eliminar(idCapitulo: string): Promise<void>;
  /** Aplica las nuevas posiciones de una fase en una sola transacción. */
  abstract reordenar(fase: FaseNarrativa, cambios: NuevoOrden[]): Promise<void>;
}
