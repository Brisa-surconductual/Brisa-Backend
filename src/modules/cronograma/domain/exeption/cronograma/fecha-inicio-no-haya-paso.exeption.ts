import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class FechaInicioNoHayaPasoException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA' as const;

  constructor() {
    super('La fecha de inicio ya paso', 'FECHA_INICIO_NO_HAYA_PASO');
  }
}
