/** Series temporales de la cohorte activa, alineadas por unidad (RF-141). */
export interface EvolucionTemporal {
  id_cohorte: string;
  estado: 'ACTUALIZADO' | 'PENDIENTE';
  datos: DatosEvolucionTemporal | null;
  serie_unidades_temporales: string[];
  serie_adherencia_promedio: (number | null)[];
  serie_nivel_progreso_distribucion: Record<string, number>[];
  serie_craving_promedio: (number | null)[];
  unidades_con_datos_insuficientes: string[];
  fecha_actualizacion: string | null;
  filtros_aplicados?: {
    modalidad_terapeutica?: 'GRUPAL' | 'PERSONALIZADA';
    incluir_historicas?: boolean;
  };
  mensaje?: string;
}

export interface DatosEvolucionTemporal {
  fecha_actualizacion: string;
  id_ultima_unidad_transcurrida: string | null;
  indicadores: {
    id_unidad_temporal: string;
    adherencia_promedio: number | null;
    nivel_progreso_distribucion: Record<string, number>;
    craving_promedio: number | null;
    alertas_pendientes?: { INACTIVIDAD: number; CRAVING_ELEVADO: number };
    alertas_generadas?: { INACTIVIDAD: number; CRAVING_ELEVADO: number };
  }[];
}
