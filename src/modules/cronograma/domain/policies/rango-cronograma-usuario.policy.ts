export interface IntervaloUnidadTemporal {
  fechaInicio: Date;
  fechaFin: Date;
}

export interface RangoCronogramaUsuario {
  fechaInicio: Date;
  fechaFin: Date;
}

/**
 * Rango efectivo del cronograma de un participante (RF-22B): parte de su fecha
 * de inicio y conserva la duración total de la plantilla, del primer inicio al
 * final del último día de las unidades temporales (`fechaFin` es inclusivo).
 * Sin unidades o con una duración negativa no hay rango.
 */
const MS_POR_DIA = 24 * 60 * 60 * 1000;

export function calcularRangoCronogramaUsuario(
  fechaInicioUsuario: Date,
  unidades: readonly IntervaloUnidadTemporal[],
): RangoCronogramaUsuario | null {
  if (unidades.length === 0) {
    return null;
  }

  const inicioPlantilla = Math.min(
    ...unidades.map((unidad) => unidad.fechaInicio.getTime()),
  );
  const finPlantilla = Math.max(
    ...unidades.map((unidad) => unidad.fechaFin.getTime()),
  );
  if (finPlantilla < inicioPlantilla) {
    return null;
  }

  const duracion = finPlantilla + MS_POR_DIA - inicioPlantilla;

  return {
    fechaInicio: fechaInicioUsuario,
    fechaFin: new Date(fechaInicioUsuario.getTime() + duracion),
  };
}
