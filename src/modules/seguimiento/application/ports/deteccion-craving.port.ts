export interface SenalCraving {
  idUsuario: string;
  origen: 'CHAT' | 'SOS';
  idSesion: string;
  nivelOriginal: number | null;
  fecha: Date;
}

export interface DeteccionCravingPort {
  evaluar(senal: SenalCraving): Promise<void>;
}
