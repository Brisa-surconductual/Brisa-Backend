import {
  bloqueadoPorSos,
  maximoBloqueoSos,
  proximaRevisionSos,
} from './bloqueo-sos.policy';

describe('RF-161: política de bloqueo SOS', () => {
  const estado = { en_curso: true, iniciada_en: '2026-12-14T14:50:00-05:00' };

  it('bloquea hasta 60 minutos y libera exactamente al alcanzar el máximo', () => {
    expect(
      bloqueadoPorSos(estado, 60, new Date('2026-12-14T15:49:59-05:00')),
    ).toBe(true);
    expect(
      bloqueadoPorSos(estado, 60, new Date('2026-12-14T15:50:00-05:00')),
    ).toBe(false);
  });

  it('acepta un máximo menor, limita la configuración a 60 y falla de forma segura', () => {
    expect(
      bloqueadoPorSos(estado, 5, new Date('2026-12-14T14:55:00-05:00')),
    ).toBe(false);
    expect(maximoBloqueoSos(61)).toBe(60);
    expect(maximoBloqueoSos(0)).toBe(60);
    expect(bloqueadoPorSos({ en_curso: true, iniciada_en: null }, 60)).toBe(
      true,
    );
    expect(bloqueadoPorSos({ en_curso: false, iniciada_en: null }, 60)).toBe(
      false,
    );
  });

  it('no agenda un reintento después del vencimiento', () => {
    const ahora = new Date('2026-12-14T15:00:00-05:00');
    const expira = new Date('2026-12-14T15:00:01-05:00');
    expect(proximaRevisionSos(expira, ahora)).toEqual(expira);
  });
});
