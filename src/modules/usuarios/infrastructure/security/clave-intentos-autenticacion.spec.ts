import {
  claveIntentosAutenticacion,
  normalizarIpAutenticacion,
} from './clave-intentos-autenticacion';

describe('Claves de intentos de autenticación', () => {
  const anterior = process.env.AUTH_ATTEMPTS_HASH_SECRET;

  afterEach(() => {
    if (anterior === undefined) delete process.env.AUTH_ATTEMPTS_HASH_SECRET;
    else process.env.AUTH_ATTEMPTS_HASH_SECRET = anterior;
  });

  it('normaliza el correo y mantiene una clave de hash estable', () => {
    const clave = claveIntentosAutenticacion(
      'CORREO',
      '  PRUEBA@example.invalid ',
    );
    expect(clave).toMatch(/^[0-9a-f]{64}$/);
    expect(clave).toBe(
      claveIntentosAutenticacion('CORREO', 'prueba@example.invalid'),
    );
  });

  it('agrupa la misma IP en sus representaciones IPv4 e IPv6 mapeada', () => {
    expect(normalizarIpAutenticacion('::ffff:192.0.2.1')).toBe('192.0.2.1');
    expect(claveIntentosAutenticacion('IP', '::FFFF:C000:201')).toBe(
      claveIntentosAutenticacion('IP', '192.0.2.1'),
    );
    expect(claveIntentosAutenticacion('IP', '2001:0DB8:0:0:0:0:0:1')).toBe(
      claveIntentosAutenticacion('IP', '2001:db8::1'),
    );
  });

  it('utiliza un HMAC cuando se configura un secreto compartido', () => {
    delete process.env.AUTH_ATTEMPTS_HASH_SECRET;
    const sinSecreto = claveIntentosAutenticacion('IP', '192.0.2.1');
    process.env.AUTH_ATTEMPTS_HASH_SECRET = 'secreto-prueba';
    const conSecreto = claveIntentosAutenticacion('IP', '192.0.2.1');
    expect(conSecreto).not.toBe(sinSecreto);
    expect(conSecreto).toBe(claveIntentosAutenticacion('IP', '192.0.2.1'));
  });
});
