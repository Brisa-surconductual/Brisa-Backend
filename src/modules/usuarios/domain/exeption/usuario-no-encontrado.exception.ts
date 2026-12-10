import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export class UsuarioNoEncontradoException extends ExcepcionDominio {
  readonly tipo = 'NO_ENCONTRADO' as const;

  constructor() {
    super(
      'No se encontró un usuario con el ID proporcionado.',
      'USUARIO_NO_ENCONTRADO',
    );
  }
}
