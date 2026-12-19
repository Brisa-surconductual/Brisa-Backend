import { crearPoliticaIntentosAutenticacion } from './environment-intentos-autenticacion.config';
import { LIMITES_INTENTOS_AUTENTICACION } from '../../domain/policies/intentos-autenticacion.policy';

describe('Configuración de intentos de autenticación', () => {
  const variables = [
    'AUTH_CAPTCHA_EMAIL_THRESHOLD',
    'AUTH_CAPTCHA_IP_THRESHOLD',
    'AUTH_LOCK_EMAIL_THRESHOLD',
    'AUTH_WINDOW_MINUTES',
    'AUTH_LOCK_MINUTES',
  ];
  const originales = variables.map((variable) => process.env[variable]);

  beforeEach(() => {
    for (const variable of variables) delete process.env[variable];
  });

  afterEach(() => {
    variables.forEach((variable, indice) => {
      const valor = originales[indice];
      if (valor === undefined) delete process.env[variable];
      else process.env[variable] = valor;
    });
  });

  it('utiliza los valores de RF-02 cuando no se especifican variables', () => {
    expect(crearPoliticaIntentosAutenticacion().limites).toEqual(
      LIMITES_INTENTOS_AUTENTICACION,
    );
  });

  it('acepta los umbrales y duraciones de entorno', () => {
    process.env.AUTH_CAPTCHA_EMAIL_THRESHOLD = '2';
    process.env.AUTH_CAPTCHA_IP_THRESHOLD = '5';
    process.env.AUTH_LOCK_EMAIL_THRESHOLD = '4';
    process.env.AUTH_WINDOW_MINUTES = '8';
    process.env.AUTH_LOCK_MINUTES = '9';
    expect(crearPoliticaIntentosAutenticacion().limites).toEqual({
      captchaCorreo: 2,
      captchaIp: 5,
      pausaCorreo: 4,
      ventanaMs: 480_000,
      pausaMs: 540_000,
    });
  });

  it('rechaza valores inválidos o un umbral de pausa inferior al de captcha', () => {
    process.env.AUTH_WINDOW_MINUTES = '0';
    expect(() => crearPoliticaIntentosAutenticacion()).toThrow(
      'AUTH_WINDOW_MINUTES',
    );
    delete process.env.AUTH_WINDOW_MINUTES;
    process.env.AUTH_LOCK_EMAIL_THRESHOLD = '2';
    expect(() => crearPoliticaIntentosAutenticacion()).toThrow(
      'AUTH_LOCK_EMAIL_THRESHOLD',
    );
  });
});
