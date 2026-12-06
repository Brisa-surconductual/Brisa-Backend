export abstract class AuditoriaDiarioRepository {
  /**
   * RF-47 / RF-48: intento de leer el historial de otro usuario. `idObjetivo`
   * es el UUID solicitado, o `null` si lo enviado no era un UUID (no se guarda
   * texto libre).
   */
  abstract registrarIntentoAccesoAjeno(
    idActor: string,
    idObjetivo: string | null,
  ): Promise<void>;
}
