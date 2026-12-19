import type { EventoRegistroCompletado } from '../../../../shared/application/contracts/registro-completado';
import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

export class RecepcionRegistroNoDisponibleException extends ExcepcionInfraestructura {
  readonly tipo = 'NO_DISPONIBLE';

  constructor(cause: unknown) {
    super(
      'La recepción del registro no está disponible.',
      'RECEPCION_REGISTRO_NO_DISPONIBLE',
      cause,
    );
  }
}

export abstract class RecepcionRegistroCompletadoRepository {
  /** Reserva exclusiva; false para un evento procesado o en procesamiento. */
  abstract reservar(
    evento: EventoRegistroCompletado,
    idReserva: string,
  ): Promise<boolean>;

  abstract completar(idEvento: string, idReserva: string): Promise<void>;

  abstract liberar(idEvento: string, idReserva: string): Promise<void>;
}
