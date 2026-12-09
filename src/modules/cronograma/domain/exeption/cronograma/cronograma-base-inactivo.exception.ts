import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class CronogramaBaseInactivoException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO' as const;

  constructor() {
    super(
      'No es posible inicializar el cronograma porque no se encuentra activo.',
      'CRONOGRAMA_BASE_INACTIVO',
    );
  }
}
