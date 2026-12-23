import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

/** RF-118: el estudiante pidió un recurso o un id_usuario que no es suyo. */
export class RecursoNarrativoAjenoException extends ExcepcionDominio {
  readonly tipo = 'PROHIBIDO';

  constructor() {
    super(
      'Acceso denegado. El recurso narrativo no pertenece al usuario autenticado.',
      'RECURSO_NARRATIVO_AJENO',
    );
  }
}
