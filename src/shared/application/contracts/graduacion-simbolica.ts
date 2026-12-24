export interface EventoGraduacionSimbolica {
  id_usuario: string;
  id_evento_graduacion: string;
  fecha_graduacion: string;
}

export interface GraduacionSilenciada {
  silenciado: true;
  canceladas: number;
}
