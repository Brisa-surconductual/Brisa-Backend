import { NodoDiagnostico } from './diagnostico-arbol';

/** Lo que impide publicar un flujo en su unidad temporal. */
export interface DiagnosticoUnidad {
  /** Días de la unidad (último día incluido). */
  dias_unidad: number;
  nodos_sin_dia: NodoDiagnostico[];
  nodos_fuera_de_rango: (NodoDiagnostico & { dia_unidad: number })[];
  /** `id_transicion` es null en el avance implícito (nodo sin respuesta). */
  transiciones_a_dia_anterior: {
    id_transicion: string | null;
    origen: NodoDiagnostico & { dia_unidad: number };
    destino: NodoDiagnostico & { dia_unidad: number };
  }[];
  /** Nodos cuyo contenido no es de la unidad o no tiene recursos del chat. */
  nodos_con_contenido_no_permitido: NodoDiagnostico[];
}

export function unidadSinProblemas(diagnostico: DiagnosticoUnidad): boolean {
  return (
    diagnostico.nodos_sin_dia.length === 0 &&
    diagnostico.nodos_fuera_de_rango.length === 0 &&
    diagnostico.transiciones_a_dia_anterior.length === 0 &&
    diagnostico.nodos_con_contenido_no_permitido.length === 0
  );
}
