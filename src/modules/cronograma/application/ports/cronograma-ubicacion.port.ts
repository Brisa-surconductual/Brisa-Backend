export interface UnidadEfectivaUsuario {
  id_unidad_temporal: string;
  fecha_inicio_efectiva: string;
  fecha_fin_efectiva: string;
  inicio_instante: Date;
  /** Exclusivo: en este instante la unidad ya terminó. */
  fin_instante: Date;
}

export interface UnidadesEfectivasUsuario {
  tiene_cronograma: boolean;
  finalizado: boolean;
  unidades: UnidadEfectivaUsuario[];
}

export abstract class CronogramaUbicacionPort {
  abstract unidadesEfectivasUsuario(
    idUsuario: string,
    fechaCalculo?: Date,
  ): Promise<UnidadesEfectivasUsuario>;
}
