import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class CronogramaNoEncontradoException extends ExcepcionDominio {
  readonly tipo = 'NO_ENCONTRADO' as const;

  constructor() {
    super('Cronograma no encontrado.', 'CRONOGRAMA_NO_ENCONTRADO');
  }
}
