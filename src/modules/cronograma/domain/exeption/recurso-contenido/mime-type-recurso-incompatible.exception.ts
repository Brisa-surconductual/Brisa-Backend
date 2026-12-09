import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class MimeTypeRecursoIncompatibleException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA' as const;

  constructor() {
    super(
      'El MIME type no corresponde con el tipo de recurso seleccionado.',
      'MIME_TYPE_RECURSO_INCOMPATIBLE',
    );
  }
}
