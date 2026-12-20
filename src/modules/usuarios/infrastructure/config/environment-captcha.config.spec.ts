import { EnvironmentCaptchaConfig } from './environment-captcha.config';

describe('Configuración del captcha', () => {
  it('está apagado por defecto y no exige secretos', () => {
    const config = new EnvironmentCaptchaConfig({});
    expect(config.activo()).toBe(false);
    expect(config.secretoPase.length).toBeGreaterThanOrEqual(32);
  });

  it('activo toma los secretos del entorno', () => {
    const config = new EnvironmentCaptchaConfig({
      CAPTCHA_ACTIVO: 'true',
      TURNSTILE_SECRET_KEY: 'a',
      REGISTRO_PASE_SECRET: 'b'.repeat(32),
    });
    expect(config.activo()).toBe(true);
    expect(config.secretoTurnstile).toBe('a');
    expect(config.secretoPase).toBe('b'.repeat(32));
  });

  it.each([
    { TURNSTILE_SECRET_KEY: 'a' },
    { REGISTRO_PASE_SECRET: 'b'.repeat(32) },
    { TURNSTILE_SECRET_KEY: 'a', REGISTRO_PASE_SECRET: 'corto' },
  ])('activo e incompleto no arranca (%p)', (entorno) => {
    expect(
      () =>
        new EnvironmentCaptchaConfig({ CAPTCHA_ACTIVO: 'true', ...entorno }),
    ).toThrow(/TURNSTILE_SECRET_KEY|REGISTRO_PASE_SECRET/);
  });
});
