import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export class HistorialConversacionalInconsistenteException extends ExcepcionDominio {
  readonly tipo = 'NO_PROCESABLE' as const;

  constructor() {
    super(
      'El historial conversacional presenta inconsistencias.',
      'HISTORIAL_INCONSISTENTE',
    );
  }
}
