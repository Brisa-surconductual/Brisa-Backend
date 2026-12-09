import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class CronogramaActivoUsuarioNoEncontradoException extends ExcepcionDominio {
  readonly tipo = 'NO_ENCONTRADO' as const;

  constructor() {
    super(
      'El usuario no tiene un cronograma activo asignado.',
      'CRONOGRAMA_ACTIVO_USUARIO_NO_ENCONTRADO',
    );
  }
}
