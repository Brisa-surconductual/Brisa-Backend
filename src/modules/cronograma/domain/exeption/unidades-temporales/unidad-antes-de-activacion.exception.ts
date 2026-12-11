import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

/** 422: la unidad empezaría antes de la fecha de activación del cronograma. */
export class UnidadAntesDeActivacionException extends ExcepcionDominio {
  readonly tipo = 'NO_PROCESABLE' as const;

  constructor(inicio: string, activacion: string) {
    super(
      `La unidad no puede empezar el ${inicio}: el cronograma se activa el ${activacion}. Elige esa fecha o una posterior.`,
      'UNIDAD_ANTES_DE_ACTIVACION',
    );
  }
}
