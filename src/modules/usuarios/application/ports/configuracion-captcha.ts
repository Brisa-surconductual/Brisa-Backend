export abstract class ConfiguracionCaptcha {
  /** CAPTCHA_ACTIVO: apagado no se exige captcha ni pase de registro. */
  abstract activo(): boolean;
}
