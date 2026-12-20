import {
  proximoCierreUnidades,
  unidadIniciada,
  unidadTerminada,
  unidadVigente,
} from './unidad-terminada.policy';

const u = (inicio: string, fin: string) => ({
  inicio_instante: new Date(inicio),
  fin_instante: new Date(fin),
});

describe('unidad terminada (RF-22 / RF-75)', () => {
  const primera = u('2026-12-14T18:57:00-05:00', '2026-12-21T18:57:00-05:00');
  const segunda = u('2026-12-21T18:57:00-05:00', '2026-12-28T18:57:00-05:00');

  it('termina exactamente en su instante de fin, no al cambiar el día', () => {
    const antes = new Date('2026-12-21T18:56:59.999-05:00');
    const justo = new Date('2026-12-21T18:57:00-05:00');
    expect(unidadTerminada(primera, antes)).toBe(false);
    expect(unidadTerminada(primera, justo)).toBe(true);
  });

  it('en el instante del cambio solo la unidad nueva está vigente', () => {
    const antes = new Date('2026-12-21T10:00:00-05:00');
    const justo = new Date('2026-12-21T18:57:00-05:00');
    expect(unidadVigente(primera, antes)).toBe(true);
    expect(unidadVigente(segunda, antes)).toBe(false);
    expect(unidadVigente(primera, justo)).toBe(false);
    expect(unidadVigente(segunda, justo)).toBe(true);
  });

  it('el próximo cierre es el fin de la primera unidad sin terminar', () => {
    const unidades = [primera, segunda];
    expect(
      proximoCierreUnidades(unidades, new Date('2026-12-21T00:00:00-05:00')),
    ).toEqual(primera.fin_instante);
    expect(proximoCierreUnidades(unidades, primera.fin_instante)).toEqual(
      segunda.fin_instante,
    );
    expect(proximoCierreUnidades(unidades, segunda.fin_instante)).toBeNull();
  });
});

describe('unidad iniciada (RF-22)', () => {
  it('empieza en su instante de inicio, no a las 00:00 de ese día', () => {
    const unidad = u('2026-12-21T18:57:00-05:00', '2026-12-28T18:57:00-05:00');
    expect(unidadIniciada(unidad, new Date('2026-12-21T00:00:00-05:00'))).toBe(
      false,
    );
    expect(unidadIniciada(unidad, unidad.inicio_instante)).toBe(true);
  });
});
