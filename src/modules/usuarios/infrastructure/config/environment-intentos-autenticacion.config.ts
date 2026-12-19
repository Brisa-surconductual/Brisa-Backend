import {
  LIMITES_INTENTOS_AUTENTICACION,
  type LimitesIntentosAutenticacion,
  PoliticaIntentosAutenticacion,
} from '../../domain/policies/intentos-autenticacion.policy';

export function crearPoliticaIntentosAutenticacion(): PoliticaIntentosAutenticacion {
  const predeterminados = LIMITES_INTENTOS_AUTENTICACION;
  const entero = (nombre: string, defecto: number): number => {
    const valor = Number(process.env[nombre] ?? defecto);
    if (!Number.isSafeInteger(valor) || valor <= 0 || valor > 1_000_000) {
      throw new Error(`${nombre} debe ser un entero positivo válido.`);
    }
    return valor;
  };
  const limites: LimitesIntentosAutenticacion = {
    captchaCorreo: entero(
      'AUTH_CAPTCHA_EMAIL_THRESHOLD',
      predeterminados.captchaCorreo,
    ),
    captchaIp: entero('AUTH_CAPTCHA_IP_THRESHOLD', predeterminados.captchaIp),
    pausaCorreo: entero(
      'AUTH_LOCK_EMAIL_THRESHOLD',
      predeterminados.pausaCorreo,
    ),
    ventanaMs:
      entero('AUTH_WINDOW_MINUTES', predeterminados.ventanaMs / 60_000) *
      60_000,
    pausaMs:
      entero('AUTH_LOCK_MINUTES', predeterminados.pausaMs / 60_000) * 60_000,
  };
  if (limites.pausaCorreo <= limites.captchaCorreo) {
    throw new Error(
      'AUTH_LOCK_EMAIL_THRESHOLD debe superar AUTH_CAPTCHA_EMAIL_THRESHOLD.',
    );
  }
  return new PoliticaIntentosAutenticacion(limites);
}
