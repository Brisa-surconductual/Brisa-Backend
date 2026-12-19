/** Contrato interno M01 → M07 (RF-06). */
export interface EventoRegistroCompletado {
  id_evento_registro: string;
  id_usuario_estudiante: string;
  fecha_registro_completo: string;
}

export interface RegistroCompletadoRecibido {
  recibido: true;
}
