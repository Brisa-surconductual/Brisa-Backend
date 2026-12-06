import type {
  DatosDiarioSeguimiento,
  SolicitudDatosDiarioSeguimiento,
} from '../../domain/results/datos-diario-seguimiento';

/**
 * RF-51: único punto de acceso de M-05 (Seguimiento) a los datos del diario.
 * M-05 lo inyecta importando DiarioMetricasModule; nunca lee las tablas del diario.
 * Los errores llegan como DatosDiarioSeguimientoException (codigo y mensaje).
 */
export abstract class DatosDiarioSeguimientoPort {
  abstract consultar(
    solicitud: SolicitudDatosDiarioSeguimiento,
  ): Promise<DatosDiarioSeguimiento>;
}
