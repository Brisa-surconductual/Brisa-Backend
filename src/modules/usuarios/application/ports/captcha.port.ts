export abstract class CaptchaPort {
  /** Verifica una prueba de un solo uso y respeta la cancelación solicitada. */
  abstract verificar(
    token: string,
    ip: string,
    signal: AbortSignal,
  ): Promise<boolean>;
}
