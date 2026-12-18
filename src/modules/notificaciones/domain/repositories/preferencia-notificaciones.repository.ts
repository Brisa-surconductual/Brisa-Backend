import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';
import type {
  PreferenciaNotificaciones,
  ResultadoCambioPreferencia,
} from '../entities/preferencia-notificaciones.entity';

export class PersistenciaPreferenciaNoDisponibleException extends ExcepcionInfraestructura {
  readonly tipo = 'NO_DISPONIBLE';

  constructor(cause: unknown) {
    super(
      'La preferencia de notificaciones no está disponible.',
      'PREFERENCIA_NOTIFICACIONES_NO_DISPONIBLE',
      cause,
    );
  }
}

export abstract class PreferenciaNotificacionesRepository {
  /** Sin cambios previos: activas y sin fecha. */
  abstract obtener(idUsuario: string): Promise<PreferenciaNotificaciones>;

  /**
   * Aplica la preferencia en una sola transacción. Si no cambia nada devuelve
   * lo vigente con `canceladas: 0` y no deja registro. Al apagar, guarda el
   * cambio en su historial y cancela lo generado o pendiente (historial y cola).
   */
  abstract cambiar(
    idUsuario: string,
    activas: boolean,
  ): Promise<ResultadoCambioPreferencia>;

  /** De los usuarios dados, los que tienen las notificaciones desactivadas. */
  abstract desactivadas(idsUsuario: string[]): Promise<Set<string>>;
}
