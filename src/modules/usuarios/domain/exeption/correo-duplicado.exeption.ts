import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export class CorreoDuplicadoException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO' as const;

  constructor() {
    super(
      'La dirección de correo ingresada ya se encuentra registrada. Por favor, utilice una dirección diferente o inicie sesión si ya tiene una cuenta.',
      'CORREO_DUPLICADO',
    );
  }
}
