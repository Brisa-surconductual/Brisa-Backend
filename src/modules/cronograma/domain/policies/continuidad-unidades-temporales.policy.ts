export interface UnidadParaContinuidad {
  nombre: string;
  fechaInicio: Date;
  fechaFin: Date;
}

export interface RupturaContinuidad {
  tipo: 'HUECO' | 'SOLAPE';
  anterior: UnidadParaContinuidad;
  siguiente: UnidadParaContinuidad;
  /** Días sin unidad (HUECO) o días compartidos (SOLAPE). */
  dias: number;
}

const MS_POR_DIA = 24 * 60 * 60 * 1000;

/**
 * Las unidades de un cronograma deben cubrir el programa sin días libres:
 * `fechaFin` es el último día de la unidad (inclusivo), así que cada unidad
 * empieza el día siguiente al fin de la anterior. Devuelve la primera ruptura
 * en orden cronológico, o null si las unidades son continuas.
 */
export function buscarRupturaContinuidad(
  unidades: readonly UnidadParaContinuidad[],
): RupturaContinuidad | null {
  const ordenadas = [...unidades].sort(
    (a, b) => a.fechaInicio.getTime() - b.fechaInicio.getTime(),
  );

  for (let i = 1; i < ordenadas.length; i++) {
    const anterior = ordenadas[i - 1];
    const siguiente = ordenadas[i];
    const diferencia = Math.round(
      (siguiente.fechaInicio.getTime() - anterior.fechaFin.getTime()) /
        MS_POR_DIA,
    );

    if (diferencia > 1) {
      return { tipo: 'HUECO', anterior, siguiente, dias: diferencia - 1 };
    }
    if (diferencia < 1) {
      return { tipo: 'SOLAPE', anterior, siguiente, dias: 1 - diferencia };
    }
  }

  return null;
}

/**
 * Instante en que termina una unidad: la medianoche siguiente a su `fechaFin`
 * (último día, inclusivo). La disponibilidad de un contenido puede llegar
 * hasta ahí.
 */
export function finDelUltimoDia(fechaFin: Date): Date {
  return new Date(fechaFin.getTime() + MS_POR_DIA);
}

/** Días que dura una unidad, contando el primero y el último. */
export function diasDeUnidad(fechaInicio: Date, fechaFin: Date): number {
  return (
    Math.round((fechaFin.getTime() - fechaInicio.getTime()) / MS_POR_DIA) + 1
  );
}
