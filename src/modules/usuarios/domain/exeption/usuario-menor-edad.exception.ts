import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export class UsuarioMenorEdadException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA' as const;

  constructor() {
    super(
      'El usuario debe tener al menos 18 años cumplidos.',
      'USUARIO_MENOR_EDAD',
    );
  }
}
