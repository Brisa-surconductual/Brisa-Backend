import { Injectable } from '@nestjs/common';
import {
  CaptchaInvalidoException,
  CaptchaNoDisponibleException,
} from '../../domain/exeption/control-intentos-autenticacion.exception';
import { CaptchaPort } from '../ports/captcha.port';
import { ConfiguracionCaptcha } from '../ports/configuracion-captcha';

const ESPERA_MAXIMA_MS = 3_000;

/** Regla común de login, registro y recuperación: 3 s y falla cerrada. */
@Injectable()
export class VerificacionCaptchaService {
  constructor(
    private readonly captcha: CaptchaPort,
    private readonly configuracion: ConfiguracionCaptcha,
  ) {}

  activo(): boolean {
    return this.configuracion.activo();
  }

  /** Para operaciones que exigen captcha siempre (registro y recuperación). */
  async exigir(token: string | undefined, ip: string): Promise<void> {
    if (!this.activo()) return;
    const prueba = token?.trim();
    if (!prueba || !(await this.verificar(prueba, ip)))
      throw new CaptchaInvalidoException();
  }

  async verificar(token: string, ip: string): Promise<boolean> {
    const controller = new AbortController();
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        this.captcha.verificar(token, ip, controller.signal),
        new Promise<never>((_, rechazar) => {
          temporizador = setTimeout(() => {
            rechazar(new CaptchaNoDisponibleException());
            controller.abort();
          }, ESPERA_MAXIMA_MS);
        }),
      ]);
    } catch (cause) {
      if (cause instanceof CaptchaNoDisponibleException) throw cause;
      throw new CaptchaNoDisponibleException(cause);
    } finally {
      if (temporizador) clearTimeout(temporizador);
    }
  }
}
