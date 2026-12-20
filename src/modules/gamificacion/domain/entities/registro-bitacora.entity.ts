import { TipoEventoNarrativo } from '../enums/tipo-evento-narrativo.enum';

export interface RegistroBitacoraProps {
  readonly idRegistro: string;
  readonly tipoEvento: TipoEventoNarrativo;
  readonly idUsuario: string;
  readonly idRecursoNarrativo: string | null;
  readonly estadoAnterior: Readonly<Record<string, unknown>> | null;
  readonly estadoNuevo: Readonly<Record<string, unknown>> | null;
  readonly idSesion: string | null;
  readonly marcaTemporal: Date;
  readonly fechaRegistro: Date;
}

/** RF-119: registro de solo inserción, sin texto libre ni datos clínicos. */
export class RegistroBitacora {
  constructor(readonly datos: RegistroBitacoraProps) {}
}
