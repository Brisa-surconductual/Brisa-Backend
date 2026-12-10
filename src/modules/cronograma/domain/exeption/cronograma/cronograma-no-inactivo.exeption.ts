import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class CronogramaNoInactivoException extends ExcepcionDominio {
  readonly tipo = 'NO_PROCESABLE' as const;

  constructor() {
    super(
      'El cronograma debe estar inactivo para poder validarse y activarse.',
      'CRONOGRAMA_NO_INACTIVO',
    );
  }
}
