import { exigir } from './reglas-comunes';

export interface PeriodoDesactivacionProps {
  readonly idPeriodo: string;
  readonly idUsuario: string;
  readonly fechaInicio: Date;
  readonly fechaFin: Date | null;
}

/** RF-120: periodo con M-06 apagado. */
export class PeriodoDesactivacion {
  constructor(readonly datos: PeriodoDesactivacionProps) {
    exigir(
      datos.fechaFin === null || datos.fechaFin >= datos.fechaInicio,
      'PERIODO_INVALIDO',
      'El periodo no puede terminar antes de empezar.',
    );
  }
}
