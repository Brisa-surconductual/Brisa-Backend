import {
  LIMITES_INTENTOS_AUTENTICACION,
  PoliticaIntentosAutenticacion,
} from './intentos-autenticacion.policy';

describe('RF-02: política de intentos de autenticación', () => {
  const politica = new PoliticaIntentosAutenticacion(
    LIMITES_INTENTOS_AUTENTICACION,
  );
  const inicio = new Date('2026-12-19T10:00:00Z');
  const fecha = (minutos: number) =>
    new Date(inicio.getTime() + minutos * 60_000);
  const estado = (fallos: number) => ({
    fallos,
    inicioVentana: inicio,
    pausaHasta: null,
  });

  it('exige captcha desde 3 fallos por correo o 10 por IP', () => {
    expect(politica.requiereCaptcha(estado(2), estado(9), inicio)).toBe(false);
    expect(politica.requiereCaptcha(estado(3), null, inicio)).toBe(true);
    expect(politica.requiereCaptcha(null, estado(10), inicio)).toBe(true);
  });

  it('reinicia fallos exactamente al terminar la ventana de 15 minutos', () => {
    expect(politica.requiereCaptcha(estado(7), estado(10), fecha(15))).toBe(
      false,
    );
    expect(politica.registrarFallo(estado(7), fecha(15), 'CORREO')).toEqual({
      fallos: 1,
      inicioVentana: fecha(15),
      pausaHasta: null,
    });
  });

  it('pausa 15 minutos desde el octavo fallo y conserva el vencimiento original', () => {
    const pausado = politica.registrarFallo(estado(7), fecha(5), 'CORREO');
    expect(pausado).toEqual({
      fallos: 8,
      inicioVentana: inicio,
      pausaHasta: fecha(20),
    });
    expect(politica.segundosPausa(pausado, fecha(19))).toBe(60);
    expect(politica.registrarFallo(pausado, fecha(19), 'CORREO')).toEqual(
      pausado,
    );
    expect(politica.segundosPausa(pausado, fecha(20))).toBe(0);
    expect(politica.registrarFallo(pausado, fecha(20), 'CORREO')).toEqual({
      fallos: 1,
      inicioVentana: fecha(20),
      pausaHasta: null,
    });
  });

  it('por IP cuenta los fallos sin aplicar pausa', () => {
    expect(politica.registrarFallo(estado(99), fecha(1), 'IP')).toEqual({
      fallos: 100,
      inicioVentana: inicio,
      pausaHasta: null,
    });
  });

  it('respeta límites y duración personalizados', () => {
    const personalizada = new PoliticaIntentosAutenticacion({
      captchaCorreo: 1,
      captchaIp: 2,
      pausaCorreo: 2,
      ventanaMs: 60_000,
      pausaMs: 120_000,
    });
    expect(personalizada.requiereCaptcha(estado(1), null, inicio)).toBe(true);
    expect(
      personalizada.registrarFallo(estado(1), inicio, 'CORREO').pausaHasta,
    ).toEqual(fecha(2));
  });
});
