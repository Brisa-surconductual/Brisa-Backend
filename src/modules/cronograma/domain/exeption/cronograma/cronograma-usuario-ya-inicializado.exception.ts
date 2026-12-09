import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class CronogramaUsuarioYaInicializadoException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO' as const;

  constructor() {
    super(
      'El usuario ya tiene un cronograma inicializado.',
      'CRONOGRAMA_USUARIO_YA_INICIALIZADO',
    );
  }
}
