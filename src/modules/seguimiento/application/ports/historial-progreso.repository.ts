import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';
import type { UnidadHistorica } from '../../domain/historico/historico-indicador';

/** RF-71: no fue posible leer el historial persistido. */
export class HistorialNoDisponibleException extends ExcepcionInfraestructura {
  readonly tipo = 'FALLO_INTERNO' as const;

  constructor(cause: unknown) {
    super(
      'No fue posible consultar las métricas históricas del usuario.',
      'ERROR_CONSULTA_HISTORICO',
      cause,
    );
  }
}

export abstract class HistorialProgresoRepository {
  /**
   * Las unidades cerradas del usuario más las `idsAbiertas` que aún no tienen
   * cierre. Solo lee lo persistido, en una sola consulta.
   */
  abstract leer(
    idUsuario: string,
    idsAbiertas: readonly string[],
  ): Promise<UnidadHistorica[]>;
}
