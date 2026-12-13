import type { EstadoFuenteAgregada } from '../../domain/enums/estado-fuente-agregada.enum';
import type { FiltrosAgregados } from '../../domain/results/filtros-agregados';

export interface ConsultaEvolucionSeguimiento {
  modalidad_terapeutica?: FiltrosAgregados['modalidad_terapeutica'];
  incluir_historicas?: boolean;
}

export type ResultadoEvolucionSeguimiento = { id_cohorte: string } & (
  | { estado: typeof EstadoFuenteAgregada.ACTUALIZADO; datos: unknown }
  | {
      estado:
        | typeof EstadoFuenteAgregada.NO_DISPONIBLE
        | typeof EstadoFuenteAgregada.PENDIENTE;
    }
);

/**
 * RF-78 por RF-55. Los datos incluyen fecha_actualizacion,
 * id_ultima_unidad_transcurrida (null al inicio) e indicadores por unidad.
 * Un fallo técnico debe informarse para toda la serie.
 */
export abstract class EvolucionSeguimientoPort {
  abstract obtener(
    idCohorte: string,
    consulta?: ConsultaEvolucionSeguimiento,
  ): Promise<ResultadoEvolucionSeguimiento>;
}
