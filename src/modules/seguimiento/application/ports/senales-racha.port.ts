export interface SenalRachaPendiente {
  id_senal: string;
  id_usuario: string;
  fecha_dia_ausencia: string;
  racha_en_pausa: number;
  timestamp_registro: string;
}

/**
 * Puerto interno hacia M-07 (RF-159), sin HTTP. M-05 registra la señal
 * RACHA_EN_PAUSA y M-07 la consulta; M-05 no envía la notificación.
 */
export abstract class SenalesRachaPort {
  /** Señales sin consumir, de la más antigua a la más reciente. No las marca. */
  abstract listarPendientes(): Promise<SenalRachaPendiente[]>;
}
