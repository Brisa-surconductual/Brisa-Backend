/**
 * RF-41: tipo de guía. Hoy el banco del cronograma no guarda el tipo de cada
 * guía, así que todas se presentan como PREGUNTA; el dato real queda para otra
 * HU.
 */
export type TipoGuiaDiario = 'PREGUNTA' | 'TEMA' | 'PALABRA_CLAVE';

export interface GuiaDiario {
  id_guia: string;
  tipo: TipoGuiaDiario;
  texto: string;
}

/** Respuesta de GET /diario/guias. Sin unidad activa, unidad en null e items vacío. */
export interface GuiasDiario {
  id_unidad_temporal: string | null;
  nombre_unidad: string | null;
  maximo: number;
  items: GuiaDiario[];
}
