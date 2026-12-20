import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';
import type {
  NotificacionHistorial,
  NuevaNotificacionHistorial,
} from '../entities/notificacion-historial.entity';
import type { EstadoEntrega } from '../enums/estado-entrega.enum';
import type { ResultadoEnvioPush } from '../push.types';

export class PersistenciaHistorialNoDisponibleException extends ExcepcionInfraestructura {
  readonly tipo = 'NO_DISPONIBLE';

  constructor(cause: unknown) {
    super(
      'El historial de notificaciones no está disponible.',
      'HISTORIAL_NO_DISPONIBLE',
      cause,
    );
  }
}

export interface CambioEstadoNotificacion {
  idNotificacion: string;
  /** Estado que se leyó: si ya cambió, el guardado se rechaza. */
  estadoEsperado: EstadoEntrega;
  estado: EstadoEntrega;
  causa: string | null;
  entregadoEn: Date | null;
}

/** Aviso a participantes (RF-172) cuyo historial no refleja un estado final. */
export interface AvisoSinCerrar {
  idNotificacion: string;
  estadoEntrega: 'GENERADA' | 'PENDIENTE';
  /** `null` si nunca llegó a la cola de entrega. */
  envio: Pick<ResultadoEnvioPush, 'estado' | 'causa' | 'entregadoEn'> | null;
}

export interface PaginaHistorial {
  items: NotificacionHistorial[];
  total: number;
}

export abstract class HistorialNotificacionesRepository {
  /**
   * Inserta la notificación. Si ya existe una para el mismo usuario, evento e
   * id_evento (o el mismo id_notificacion) no escribe nada y devuelve la
   * existente con `creada: false`.
   */
  abstract registrar(
    nueva: NuevaNotificacionHistorial,
  ): Promise<{ creada: boolean; notificacion: NotificacionHistorial }>;

  /** Lectura del sistema para actualizar estados; no se expone al usuario. */
  abstract buscarPorId(
    idNotificacion: string,
  ): Promise<NotificacionHistorial | null>;

  /**
   * Solo avisos NUEVO_ESTUDIANTE con destino PARTICIPANTES, los más antiguos
   * primero: los que tienen el envío ya terminado y los que siguen sin envío
   * pasados `minutosSinEnvio`.
   */
  abstract listarAvisosSinCerrar(
    minutosSinEnvio: number,
    limite: number,
  ): Promise<AvisoSinCerrar[]>;

  /** `false` si el estado ya no era el esperado (cambio concurrente). */
  abstract guardarEstado(cambio: CambioEstadoNotificacion): Promise<boolean>;

  /**
   * Guarda `leida_en` solo si el aviso es de ese usuario y aún no estaba leído.
   * Si ya estaba leído devuelve el registro sin cambiarlo; si no es suyo, `null`.
   */
  abstract marcarLeida(
    idUsuario: string,
    idNotificacion: string,
    ahora: Date,
  ): Promise<NotificacionHistorial | null>;

  /** Más recientes primero. El filtro por usuario es obligatorio. */
  abstract listarDeUsuario(
    idUsuario: string,
    limit: number,
    offset: number,
  ): Promise<PaginaHistorial>;
}
