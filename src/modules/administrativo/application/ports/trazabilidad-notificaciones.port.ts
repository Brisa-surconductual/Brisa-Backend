export interface PeriodoTrazabilidad {
  fecha_inicio: string;
  fecha_fin: string;
}

export interface TotalesTrazabilidad {
  total: number;
  por_estado: Record<string, number>;
  por_causa: Record<string, number>;
  por_tipo: Partial<Record<string, number>>;
}

/** Totales generales de envíos que calcula M07 (RF-165). */
export abstract class TrazabilidadNotificacionesPort {
  abstract consultarTotales(
    periodo: PeriodoTrazabilidad,
  ): Promise<TotalesTrazabilidad>;
}
