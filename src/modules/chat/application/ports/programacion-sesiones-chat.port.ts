export interface CierreSesionProgramada {
  id: string;
  unidad: string | null;
  inicio: Date;
}

export abstract class ProgramacionSesionesChatPort {
  abstract unidadesConPublicacion(ids: string[]): Promise<string[]>;
  abstract cierresRegulares(
    idUsuario: string,
    desde: Date,
    hasta: Date,
  ): Promise<CierreSesionProgramada[]>;
}
