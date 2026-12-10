import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class TipoRecursoNoMultimediaException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA' as const;

  constructor() {
    super(
      'Los recursos de texto no requieren una URL de subida.',
      'TIPO_RECURSO_NO_MULTIMEDIA',
    );
  }
}
