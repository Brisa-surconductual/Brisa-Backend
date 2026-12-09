import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class FechaInicioPausaFueraRangoException extends ExcepcionDominio {
  readonly tipo = 'NO_PROCESABLE' as const;

  constructor() {
    super(
      'La fecha de inicio de la pausa debe encontrarse dentro del rango del cronograma activo del usuario.',
      'FECHA_INICIO_PAUSA_FUERA_RANGO',
    );
  }
}
