import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class CronogramaSinContenidoProgramadoException extends ExcepcionDominio {
  readonly tipo = 'NO_PROCESABLE' as const;

  constructor() {
    super(
      'El cronograma no tiene contenido programado en ninguna de sus unidades temporales.',
      'CRONOGRAMA_SIN_CONTENIDO_PROGRAMADO',
    );
  }
}
