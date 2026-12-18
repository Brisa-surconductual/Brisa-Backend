/** Preferencia de notificaciones de un usuario (RF-96). Sin cambios previos, `actualizadoEn` es `null`. */
export interface PreferenciaNotificaciones {
  activas: boolean;
  actualizadoEn: Date | null;
}

export interface ResultadoCambioPreferencia extends PreferenciaNotificaciones {
  /** Notificaciones que dejaron de estar pendientes al apagar; 0 al encender o si no hubo cambio. */
  canceladas: number;
}
