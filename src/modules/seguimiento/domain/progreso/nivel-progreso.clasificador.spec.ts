import {
  NivelProgresoClasificador,
  RANGOS_PROGRESO_POR_DEFECTO,
  umbralEntradaConsolidado,
} from './nivel-progreso.clasificador';

const clasificar = (puntaje: number | null, rangos: unknown = undefined) =>
  NivelProgresoClasificador(
    puntaje,
    puntaje === null ? 'INDICADORES_FUENTE_NO_DISPONIBLES' : null,
    rangos,
  );

describe('RF-70 NivelProgresoClasificador', () => {
  it.each([
    [0, 'INICIAL'],
    [24.9, 'INICIAL'],
    [25, 'EN_AVANCE'],
    [49.9, 'EN_AVANCE'],
    [50, 'AVANZADO'],
    [74.9, 'AVANZADO'],
    [75, 'CONSOLIDADO'],
    [99.9, 'CONSOLIDADO'],
    [100, 'CONSOLIDADO'],
  ])(
    'puntaje %d → %s (límite inferior incluido, superior excluido)',
    (p, n) => {
      expect(clasificar(p).nivel).toBe(n);
    },
  );

  it('registra los rangos aplicados y el puntaje clasificado', () => {
    const r = clasificar(60, RANGOS_PROGRESO_POR_DEFECTO);
    expect(r.puntaje).toBe(60);
    expect(r.causa).toBeNull();
    expect(r.rangos_aplicados).toEqual(RANGOS_PROGRESO_POR_DEFECTO);
    expect(r.rangos_por_defecto).toBe(false);
  });

  it('es NO_CLASIFICABLE con la misma causa si el puntaje es NO_CALCULADA', () => {
    const r = clasificar(null);
    expect(r.nivel).toBe('NO_CLASIFICABLE');
    expect(r.puntaje).toBeNull();
    expect(r.causa).toBe('INDICADORES_FUENTE_NO_DISPONIBLES');
  });

  it('aplica rangos configurados válidos', () => {
    const rangos = [
      { nivel: 'INICIAL', min: 0, max: 30 },
      { nivel: 'EN_AVANCE', min: 30, max: 60 },
      { nivel: 'AVANZADO', min: 60, max: 90 },
      { nivel: 'CONSOLIDADO', min: 90, max: 100 },
    ];
    expect(clasificar(30, rangos).nivel).toBe('EN_AVANCE');
    expect(clasificar(89.9, rangos).nivel).toBe('AVANZADO');
    expect(clasificar(100, rangos).nivel).toBe('CONSOLIDADO');
    expect(clasificar(30, rangos).rangos_por_defecto).toBe(false);
  });

  it.each([
    ['sin configurar', undefined],
    ['no es una lista', { INICIAL: [0, 25] }],
    [
      'con un hueco',
      [
        { nivel: 'INICIAL', min: 0, max: 20 },
        { nivel: 'EN_AVANCE', min: 25, max: 50 },
        { nivel: 'AVANZADO', min: 50, max: 75 },
        { nivel: 'CONSOLIDADO', min: 75, max: 100 },
      ],
    ],
    [
      'solapados',
      [
        { nivel: 'INICIAL', min: 0, max: 30 },
        { nivel: 'EN_AVANCE', min: 25, max: 50 },
        { nivel: 'AVANZADO', min: 50, max: 75 },
        { nivel: 'CONSOLIDADO', min: 75, max: 100 },
      ],
    ],
    [
      'sin llegar a 100',
      [
        { nivel: 'INICIAL', min: 0, max: 25 },
        { nivel: 'EN_AVANCE', min: 25, max: 50 },
        { nivel: 'AVANZADO', min: 50, max: 75 },
        { nivel: 'CONSOLIDADO', min: 75, max: 90 },
      ],
    ],
    [
      'con una categoría personalizada',
      [
        { nivel: 'INICIAL', min: 0, max: 25 },
        { nivel: 'EN_AVANCE', min: 25, max: 50 },
        { nivel: 'AVANZADO', min: 50, max: 75 },
        { nivel: 'MAESTRO', min: 75, max: 100 },
      ],
    ],
    [
      'con un nivel repetido',
      [
        { nivel: 'INICIAL', min: 0, max: 25 },
        { nivel: 'INICIAL', min: 25, max: 50 },
        { nivel: 'AVANZADO', min: 50, max: 75 },
        { nivel: 'CONSOLIDADO', min: 75, max: 100 },
      ],
    ],
    [
      'con límites no numéricos',
      [
        { nivel: 'INICIAL', min: 0, max: '25' },
        { nivel: 'EN_AVANCE', min: 25, max: 50 },
        { nivel: 'AVANZADO', min: 50, max: 75 },
        { nivel: 'CONSOLIDADO', min: 75, max: 100 },
      ],
    ],
  ])('usa los rangos por defecto si están %s', (_caso, rangos) => {
    const r = clasificar(80, rangos);
    expect(r.nivel).toBe('CONSOLIDADO');
    expect(r.rangos_aplicados).toEqual(RANGOS_PROGRESO_POR_DEFECTO);
    expect(r.rangos_por_defecto).toBe(true);
  });

  it('acepta los rangos en cualquier orden de la lista', () => {
    const desordenados = [...RANGOS_PROGRESO_POR_DEFECTO].reverse();
    expect(clasificar(30, desordenados).nivel).toBe('EN_AVANCE');
    expect(clasificar(30, desordenados).rangos_por_defecto).toBe(false);
  });

  it('es determinista con el mismo puntaje y los mismos rangos', () => {
    expect(clasificar(42.5)).toEqual(clasificar(42.5));
  });

  describe('umbralEntradaConsolidado', () => {
    it('devuelve 75 por defecto', () => {
      expect(umbralEntradaConsolidado(undefined)).toBe(75);
    });

    it('toma el límite inferior configurado de CONSOLIDADO', () => {
      expect(
        umbralEntradaConsolidado([
          { nivel: 'INICIAL', min: 0, max: 30 },
          { nivel: 'EN_AVANCE', min: 30, max: 60 },
          { nivel: 'AVANZADO', min: 60, max: 90 },
          { nivel: 'CONSOLIDADO', min: 90, max: 100 },
        ]),
      ).toBe(90);
    });

    it('vuelve a 75 si los rangos son inválidos', () => {
      expect(umbralEntradaConsolidado([{ nivel: 'INICIAL' }])).toBe(75);
    });
  });
});
