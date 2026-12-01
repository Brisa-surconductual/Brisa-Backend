export interface OcurrenciaDiarioChat {
  clave: string;
  fecha: Date;
}

export abstract class EventosDiarioChatPort {
  abstract ultimoConsumoReportado(
    idUsuario: string,
    hasta: Date,
  ): Promise<OcurrenciaDiarioChat | null>;

  abstract ultimaSesionCompletada(
    idUsuario: string,
    hasta: Date,
  ): Promise<OcurrenciaDiarioChat | null>;
}
