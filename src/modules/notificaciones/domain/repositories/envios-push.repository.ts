import type {
  EnvioPush,
  PayloadPush,
  ResultadoIntentoEnvio,
  UrgenciaPush,
} from '../push.types';

export interface NuevoEnvioPush {
  idNotificacion: string;
  idUsuario: string;
  payload: PayloadPush;
  urgencia: UrgenciaPush;
  topic: string | null;
  ttlSegundos: number;
}

export abstract class EnviosPushRepository {
  /**
   * Crea el envío ya en EN_PROCESO (quien lo crea ejecuta el primer intento).
   * Si el id_notificacion ya existe, no crea nada y devuelve el existente.
   */
  abstract crear(
    envio: NuevoEnvioPush,
  ): Promise<{ creado: boolean; envio: EnvioPush }>;

  /** Revalida el silencio y guarda el resultado bajo la misma exclusión por usuario. */
  abstract intentarProtegido(
    envio: EnvioPush,
    ejecutar: (sosActivo: boolean) => Promise<ResultadoIntentoEnvio>,
  ): Promise<ResultadoIntentoEnvio>;

  /** Pasa a EXPIRADA los PENDIENTE cuyo tiempo de vida terminó. */
  abstract expirarVencidos(): Promise<number>;

  /**
   * Toma hasta `limite` envíos listos (PENDIENTE vencidos o EN_PROCESO
   * abandonados) y los marca EN_PROCESO. Segura con varias instancias.
   */
  abstract reclamarListos(limite: number): Promise<EnvioPush[]>;
}
