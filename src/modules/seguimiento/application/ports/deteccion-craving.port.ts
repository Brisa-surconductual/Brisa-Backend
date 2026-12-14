export interface SenalCraving {
  idUsuario: string;
  origen: 'CHAT' | 'SOS' | 'DIARIO';
  /** Sesión del chat o entrada del diario de donde sale la señal. */
  idRegistro: string;
  nivelOriginal: number | null;
  fecha: Date;
}

export interface DeteccionCravingPort {
  evaluar(senal: SenalCraving): Promise<void>;
}
