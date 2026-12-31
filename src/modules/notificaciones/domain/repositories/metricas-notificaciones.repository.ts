import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

/** Totales de la cola (RF-97). No incluye identificadores ni contenido. */
export interface LecturaMetricasNotificaciones {
  /** En espera porque el servicio push no respondió. */
  colaDegradada: number;
  /** En espera por cualquier causa; incluye la cola degradada. */
  pendientes: number;
  /** Entregadas en las últimas 24 h; `null` si no hubo ninguna. */
  permanenciaEntregadasSegundos: number | null;
  /** De la cola degradada; `null` si está vacía. */
  antiguedadEnEsperaSegundos: number | null;
  /** De las creadas en las últimas 24 h, las que terminaron EXPIRADA. */
  expiradas: number;
  /** De las creadas en las últimas 24 h, las que ya tienen estado final. */
  finalizadas: number;
}

export class MetricasNotificacionesNoDisponiblesException extends ExcepcionInfraestructura {
  readonly tipo = 'NO_DISPONIBLE';

  constructor(cause: unknown) {
    super(
      'Las métricas de notificaciones no están disponibles.',
      'METRICAS_NOTIFICACIONES_NO_DISPONIBLES',
      cause,
    );
  }
}

export abstract class MetricasNotificacionesRepository {
  abstract leer(): Promise<LecturaMetricasNotificaciones>;
}
