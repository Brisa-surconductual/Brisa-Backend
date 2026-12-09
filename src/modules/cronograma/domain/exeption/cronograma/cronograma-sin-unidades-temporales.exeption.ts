import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class CronogramaSinUnidadesTemporalesException extends ExcepcionDominio {
  readonly tipo = 'NO_PROCESABLE' as const;

  constructor() {
    super(
      'El cronograma no tiene unidades temporales definidas.',
      'CRONOGRAMA_SIN_UNIDADES_TEMPORALES',
    );
  }
}
