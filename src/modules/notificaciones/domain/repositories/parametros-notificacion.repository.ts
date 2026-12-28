import type {
  ParametrosNotificacion,
  TipoParametro,
} from '../parametros.types';

export interface CambioParametro<T extends TipoParametro = TipoParametro> {
  anterior: ParametrosNotificacion[T];
  vigente: ParametrosNotificacion[T];
  actualizadoEn: Date;
}

export abstract class ParametrosNotificacionRepository {
  abstract obtener(): Promise<ParametrosNotificacion>;
  abstract maximoBloqueoSos(): Promise<number>;

  /**
   * Lee el valor vigente con la fila bloqueada, pide a `decidir` el nuevo y
   * lo guarda. Si `decidir` lanza, no cambia nada.
   */
  abstract actualizar<T extends TipoParametro>(
    actor: string,
    tipo: T,
    decidir: (vigente: ParametrosNotificacion[T]) => ParametrosNotificacion[T],
  ): Promise<CambioParametro<T>>;
}
