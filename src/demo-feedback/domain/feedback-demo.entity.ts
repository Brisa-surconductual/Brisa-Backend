/** Un reporte de feedback de los demos. Tabla plana `demo.feedback_demo`. */
export interface FeedbackDemo {
  modulo: string;
  ruta: string;
  satisfaccion: number;
  accion: string | null;
  comentario: string | null;
}

export interface FeedbackDemoRegistrado {
  id_feedback: string;
  fecha_creacion: Date;
}
