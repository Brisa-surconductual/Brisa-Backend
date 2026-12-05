export interface ConfiguracionDiario {
  limite_palabras: number;
  tamano_pagina: number;
  tamano_pagina_maximo: number;
  max_guias_visualizar: number;
  nube_max_seleccion: number;
}

export interface EstadoEmocionalDiario {
  codigo_estado: string;
  etiqueta: string;
  orden: number;
}

export interface CatalogoEstadosEmocionales {
  version: number;
  items: EstadoEmocionalDiario[];
}

export interface NuevaEntradaDiario {
  contenido_texto: string;
  codigo_estado: string;
  nivel_deseo_consumo: number | null;
  deseo_no_seguro: boolean;
  id_sugerencia: string | null;
  conteo_cliente_palabras: number | null;
}

export interface EntradaDiarioRegistrada {
  id_entrada: string;
  fecha_hora_registro: string;
}
