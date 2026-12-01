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

export interface HistorialDiario {
  items: EntradaHistorialDiario[];
  total: number;
  offset: number;
  limit: number;
}
