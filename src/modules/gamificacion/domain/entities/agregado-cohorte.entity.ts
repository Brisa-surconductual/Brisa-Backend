import { exigir } from './reglas-comunes';
import { EstadoAgregacion } from '../enums/estado-agregacion.enum';
import { FaseNarrativa } from '../enums/fase-narrativa.enum';

export interface AgregadoCohorteProps {
  readonly idCohorte: string;
  readonly idUnidadTemporal: string | null;
  readonly totalUsuarios: number;
  readonly porFase: readonly {
    readonly fase: FaseNarrativa;
    readonly total: number;
  }[];
  readonly totalProgramaCompletado: number;
  readonly totalConLogros: number;
  readonly totalLogros: number;
  readonly fechaActualizacion: Date;
  readonly estado: EstadoAgregacion;
}

/** RF-117: avance narrativo agregado, sin datos individuales. */
export class AgregadoCohorte {
  constructor(readonly datos: AgregadoCohorteProps) {
    exigir(
      [
        datos.totalUsuarios,
        datos.totalProgramaCompletado,
        datos.totalConLogros,
        datos.totalLogros,
      ].every((total) => Number.isInteger(total) && total >= 0) &&
        datos.totalProgramaCompletado <= datos.totalUsuarios &&
        datos.totalConLogros <= datos.totalUsuarios,
      'TOTAL_INVALIDO',
      'Los totales de la cohorte no son coherentes.',
    );
  }
}
