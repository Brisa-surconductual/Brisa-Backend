import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class DatosUsuarioInconsistentesException extends ExcepcionDominio {
  readonly tipo = 'NO_PROCESABLE' as const;

  constructor() {
    super(
      'Los datos del usuario son inconsistentes o incompletos.',
      'DATOS_USUARIO_INCONSISTENTES',
    );
  }
}
