import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class DatosEventoContenidoInvalidosException extends ExcepcionDominio {
  readonly tipo = 'NO_PROCESABLE' as const;

  constructor() {
    super(
      'Los datos del cambio de estado son incompletos o inválidos.',
      'DATOS_EVENTO_CONTENIDO_INVALIDOS',
    );
  }
}
