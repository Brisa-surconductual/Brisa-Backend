import { randomBytes } from 'node:crypto';
import { ConfiguracionCaptcha } from '../../application/ports/configuracion-captcha';

const LARGO_MINIMO_SECRETO = 32;

/**
 * Con el captcha activo, un secreto ausente impide el arranque: es preferible
 * un despliegue que falla a una aplicación que rechaza todo registro.
 */
export class EnvironmentCaptchaConfig implements ConfiguracionCaptcha {
  private readonly encendido: boolean;
  readonly secretoTurnstile: string;
  readonly secretoPase: string;

  constructor(entorno: NodeJS.ProcessEnv = process.env) {
    this.encendido = entorno.CAPTCHA_ACTIVO?.trim().toLowerCase() === 'true';
    this.secretoTurnstile = entorno.TURNSTILE_SECRET_KEY?.trim() ?? '';
    let secretoPase = entorno.REGISTRO_PASE_SECRET?.trim() ?? '';

    if (this.encendido) {
      if (!this.secretoTurnstile)
        throw new Error('CAPTCHA_ACTIVO exige TURNSTILE_SECRET_KEY.');
      if (secretoPase.length < LARGO_MINIMO_SECRETO)
        throw new Error(
          `CAPTCHA_ACTIVO exige REGISTRO_PASE_SECRET de al menos ${LARGO_MINIMO_SECRETO} caracteres.`,
        );
    }
    // Apagado, el pase se emite pero no se exige: basta uno por proceso.
    secretoPase ||= randomBytes(32).toString('hex');
    this.secretoPase = secretoPase;
  }

  activo(): boolean {
    return this.encendido;
  }
}
