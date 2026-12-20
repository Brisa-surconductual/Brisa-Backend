import { TipoInteraccion } from '../enums/tipo-interaccion.enum';

export interface InteraccionProps {
  readonly idInteraccion: string;
  readonly idUsuario: string;
  readonly tipo: TipoInteraccion;
  readonly idCapitulo: string | null;
  readonly marcaTemporal: Date;
}

/** RF-116: apertura de capítulo o consulta del resumen. */
export class Interaccion {
  constructor(readonly datos: InteraccionProps) {}
}
