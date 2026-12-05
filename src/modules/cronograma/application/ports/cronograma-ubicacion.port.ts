export interface UnidadEfectivaUsuario {
  id_unidad_temporal: string;
  fecha_inicio_efectiva: string;
  fecha_fin_efectiva: string;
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
