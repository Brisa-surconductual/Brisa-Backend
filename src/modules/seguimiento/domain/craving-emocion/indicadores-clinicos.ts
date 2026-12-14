export interface EntradaEmocional {
  fecha: string;
  codigo: string | null;
  version_catalogo: number;
  nivel: number | null;
  deseo_no_seguro: boolean;
  en_pausa: boolean;
}

export interface RegistroCraving {
  fecha: string;
  franja: string | null;
  dia_semana: string | null;
  nivel: number | null;
  fuente: 'DIARIO' | 'CHAT';
  en_pausa: boolean;
}

export interface UnidadClinica {
  id_unidad_temporal: string;
  fecha_inicio_efectiva: string;
  fecha_fin_efectiva: string;
}

export const VERSION_REGLA_CLINICA = {
  PATRONES_CRAVING: 'RF-60_v1.1',
  DISTRIBUCION_EMOCIONAL: 'RF-61_v1.1',
  CRAVING_UNIDAD: 'RF-62_v1.1',
  ASOCIACION_EMOCION_CRAVING: 'RF-64_v1.1',
} as const;

export const AGRUPACIONES_EMOCIONALES = [
  'DIARIO',
  'SEMANAL',
  'MENSUAL',
  'POR_UNIDAD_CRONOGRAMA',
] as const;

export type AgrupacionEmocional = (typeof AGRUPACIONES_EMOCIONALES)[number];
