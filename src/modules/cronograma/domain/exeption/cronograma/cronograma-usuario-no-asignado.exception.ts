import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class CronogramaUsuarioNoAsignadoException extends ExcepcionDominio {
  readonly tipo = 'NO_ENCONTRADO' as const;

  constructor() {
    super(
      'El usuario no tiene un cronograma asignado.',
      'CRONOGRAMA_USUARIO_NO_ASIGNADO',
    );
  }
}
