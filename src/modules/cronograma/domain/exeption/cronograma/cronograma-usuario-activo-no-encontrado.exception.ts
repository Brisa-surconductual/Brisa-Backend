import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class CronogramaUsuarioActivoNoEncontradoException extends ExcepcionDominio {
  readonly tipo = 'NO_PROCESABLE' as const;

  constructor() {
    super(
      'El usuario seleccionado no tiene un cronograma activo asignado.',
      'CRONOGRAMA_USUARIO_ACTIVO_NO_ENCONTRADO',
    );
  }
}
