import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class RecursoMultimediaNoAlmacenadoException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA' as const;

  constructor() {
    super(
      'El archivo no existe en el almacenamiento autorizado o aún no terminó de subir.',
      'RECURSO_MULTIMEDIA_NO_ALMACENADO',
    );
  }
}
