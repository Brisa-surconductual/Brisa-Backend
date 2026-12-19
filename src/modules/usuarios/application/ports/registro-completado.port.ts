import type {
  EventoRegistroCompletado,
  RegistroCompletadoRecibido,
} from '../../../../shared/application/contracts/registro-completado';

export abstract class RegistroCompletadoPort {
  abstract avisarRegistroCompletado(
    evento: EventoRegistroCompletado,
  ): Promise<RegistroCompletadoRecibido>;
}
