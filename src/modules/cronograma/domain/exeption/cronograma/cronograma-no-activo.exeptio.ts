import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class CronogramaNoActivoException extends ExcepcionDominio {
  readonly tipo = 'NO_PROCESABLE' as const;

  constructor() {
    super('El cronograma está activo.', 'CRONOGRAMA_NO_ACTIVO');
  }
}
