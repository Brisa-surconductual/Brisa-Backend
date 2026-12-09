import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export class UsuarioAsociadoNoEncontradoException extends ExcepcionDominio {
  readonly tipo = 'NO_ENCONTRADO' as const;

  constructor() {
    super(
      'No se encontró un usuario asociado al código de recuperación proporcionado.',
      'USUARIO_ASOCIADO_NO_ENCONTRADO',
    );
  }
}
