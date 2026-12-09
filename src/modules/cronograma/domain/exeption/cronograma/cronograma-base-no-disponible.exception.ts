import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class CronogramaBaseNoDisponibleException extends ExcepcionDominio {
  readonly tipo = 'NO_ENCONTRADO' as const;

  constructor() {
    super(
      'No se encontró un cronograma base disponible para asignar.',
      'CRONOGRAMA_BASE_NO_DISPONIBLE',
    );
  }
}
