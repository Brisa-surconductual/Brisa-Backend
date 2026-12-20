import { exigir } from './reglas-comunes';
import { EstadoLogro } from '../enums/estado-logro.enum';

export interface LogroProps {
  readonly idLogro: string;
  readonly estado: EstadoLogro;
  readonly idVersionVigente: string | null;
  readonly fechaCreacion: Date;
  readonly fechaActualizacion: Date;
}

/** RF-115: logro del catálogo; su contenido vive en las versiones. */
export class Logro {
  constructor(readonly datos: LogroProps) {
    exigir(
      datos.estado !== EstadoLogro.ACTIVO || datos.idVersionVigente !== null,
      'PUBLICACION_SIN_VERSION',
      'Un logro activo necesita su versión vigente.',
    );
  }
}
