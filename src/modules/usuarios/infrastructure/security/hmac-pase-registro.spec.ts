import { HmacPaseRegistro } from './hmac-pase-registro';

describe('HmacPaseRegistro', () => {
  let ahora = Date.parse('2026-12-20T12:00:00Z');
  const pases = new HmacPaseRegistro('secreto', () => ahora);
  const correo = 'ana@example.com';

  it('vale para el mismo correo, sin distinguir mayúsculas', () => {
    expect(pases.esValido(pases.emitir(correo), ' ANA@example.com ')).toBe(
      true,
    );
  });

  it('no vale para otro correo', () => {
    expect(pases.esValido(pases.emitir(correo), 'otro@example.com')).toBe(
      false,
    );
  });

  it('vence a los 60 minutos', () => {
    const pase = pases.emitir(correo);
    ahora += 60 * 60_000 - 1;
    expect(pases.esValido(pase, correo)).toBe(true);
    ahora += 1;
    expect(pases.esValido(pase, correo)).toBe(false);
  });

  it('rechaza pases alterados, ajenos o ausentes', () => {
    const pase = pases.emitir(correo);
    const [vence, firma] = pase.split('.');
    expect(pases.esValido(`${Number(vence) + 1}.${firma}`, correo)).toBe(false);
    expect(
      new HmacPaseRegistro('otro', () => ahora).esValido(pase, correo),
    ).toBe(false);
    for (const malo of [undefined, '', 'abc', '1.2.3', `${vence}.`])
      expect(pases.esValido(malo, correo)).toBe(false);
  });

  it('no incluye el correo en claro', () => {
    expect(pases.emitir(correo)).not.toContain('ana');
  });
});
