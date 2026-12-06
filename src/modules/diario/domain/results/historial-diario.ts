export interface FiltrosHistorialDiario {
  fecha_inicio: string | null;
  fecha_fin: string | null;
  codigo_estado: string | null;
  nivel_deseo_consumo: number | null;
}

export interface EntradaHistorialDiario {
  id_entrada: string;
  contenido_texto: string;
  conteo_palabras: number;
  estado_emocional: { codigo_estado: string; etiqueta: string };
  nivel_deseo_consumo: number | null;
  deseo_no_seguro: boolean;
  fecha_hora_registro: string;
}

/**
 * RF-47. `offset` y `limit` se conservan porque el frontend ya los consume;
 * `limit` es el tamaño de página efectivo (configuración, no lo elige el usuario).
 */
export interface HistorialDiario {
  items: EntradaHistorialDiario[];
  total: number;
  offset: number;
  limit: number;
  pagina: number;
  total_paginas: number;
  tiene_pagina_anterior: boolean;
  tiene_pagina_siguiente: boolean;
}
