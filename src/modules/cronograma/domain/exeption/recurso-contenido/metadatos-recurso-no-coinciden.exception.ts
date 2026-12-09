import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class MetadatosRecursoNoCoincidenException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA' as const;

  constructor() {
    super(
      'El MIME type o el tamaño informado no coincide con el archivo almacenado.',
      'METADATOS_RECURSO_NO_COINCIDEN',
    );
  }
}
