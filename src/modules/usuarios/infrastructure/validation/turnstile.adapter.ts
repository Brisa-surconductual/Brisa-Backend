import { Logger } from '@nestjs/common';
import { CaptchaPort } from '../../application/ports/captcha.port';
import { CaptchaNoDisponibleException } from '../../domain/exeption/control-intentos-autenticacion.exception';

const URL_VERIFICACION =
  'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** Fallos nuestros o del proveedor: no significan que el token sea malo. */
const ERRORES_DEL_SERVICIO = new Set([
  'missing-input-secret',
  'invalid-input-secret',
  'bad-request',
  'internal-error',
]);

type Fetcher = (url: string, opciones: RequestInit) => Promise<Response>;

interface RespuestaSiteverify {
  success?: boolean;
  'error-codes'?: string[];
}

export class TurnstileAdapter implements CaptchaPort {
  private readonly logger = new Logger(TurnstileAdapter.name);

  constructor(
    private readonly secreto: string,
    private readonly fetcher: Fetcher = fetch,
  ) {}

  async verificar(
    token: string,
    ip: string,
    signal: AbortSignal,
  ): Promise<boolean> {
    const cuerpo = new URLSearchParams({
      secret: this.secreto,
      response: token,
      ...(ip ? { remoteip: ip } : {}),
    });
    let resultado: RespuestaSiteverify;
    try {
      const respuesta = await this.fetcher(URL_VERIFICACION, {
        method: 'POST',
        body: cuerpo,
        signal,
      });
      if (!respuesta.ok) {
        this.avisar(`estado HTTP ${respuesta.status}`);
        throw new CaptchaNoDisponibleException(
          new Error(`siteverify respondió ${respuesta.status}`),
        );
      }
      resultado = (await respuesta.json()) as RespuestaSiteverify;
    } catch (cause) {
      if (cause instanceof CaptchaNoDisponibleException) throw cause;
      // Solo el nombre: el mensaje podría arrastrar datos de la solicitud.
      this.avisar(cause instanceof Error ? cause.name : 'error desconocido');
      throw new CaptchaNoDisponibleException(cause);
    }
    if (resultado.success === true) return true;
    const errores = resultado['error-codes'] ?? [];
    if (errores.some((codigo) => ERRORES_DEL_SERVICIO.has(codigo))) {
      this.avisar(errores.join(', '));
      throw new CaptchaNoDisponibleException(
        new Error(`siteverify: ${errores.join(', ')}`),
      );
    }
    return false;
  }

  /** Nunca token, secreto ni IP. */
  private avisar(motivo: string): void {
    this.logger.warn(`Verificación de captcha no disponible: ${motivo}.`);
  }
}
