import type { EventoGraduacionSimbolica } from '../../../../shared/application/contracts/graduacion-simbolica';

export type ResultadoMarcaSilencio =
  'MARCADO' | 'NO_ENCONTRADO' | 'NO_ESTUDIANTE' | 'EVENTO_AJENO';

export abstract class SilencioNotificacionesRepository {
  /** Confirma la marca en una transacción independiente de la cancelación. */
  abstract marcar(
    evento: EventoGraduacionSimbolica,
  ): Promise<ResultadoMarcaSilencio>;
  abstract cancelarPendientes(idUsuario: string): Promise<number>;
  abstract silenciados(idsUsuario: string[]): Promise<Set<string>>;
}
