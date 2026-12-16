import {
  PESOS_PROGRESO_POR_DEFECTO,
  PUNTAJE_EMOCIONAL_POR_DEFECTO,
  PuntajeProgresoCalculador,
  type EntradaPuntaje,
} from './puntaje-progreso.calculador';

const base: EntradaPuntaje = {
  tendencia: 'REDUCCION',
  adherencia: 70,
  distribucionEmocional: [
    { categoria: 'MOTIVADO', n_entradas: 3 },
    { categoria: 'TRISTE', n_entradas: 1 },
  ],
  pesos: PESOS_PROGRESO_POR_DEFECTO,
  tablaEmocional: PUNTAJE_EMOCIONAL_POR_DEFECTO,
  sinParticipacion: false,
};

describe('RF-69 PuntajeProgresoCalculador', () => {
  it('integra las tres dimensiones con los pesos 0.4 / 0.4 / 0.2', () => {
    const r = PuntajeProgresoCalculador(base);
    // emoción: (100×3 + 30×1) / 4 = 82.5 → 40 + 28 + 16.5
    expect(r.valor_emocional).toBe(82.5);
    expect(r.puntaje).toBe(84.5);
    expect(r.causa).toBeNull();
    expect(r.indicadores_incluidos).toEqual([
      'CONSUMO',
      'ADHERENCIA',
      'EMOCIONAL',
    ]);
    expect(r.observacion_calculo).toBeNull();
  });

  it.each([
    ['REDUCCION', 100],
    ['ESTABLE', 50],
    ['INCREMENTO', 0],
  ] as const)('convierte la tendencia %s en %d', (tendencia, valor) => {
    const r = PuntajeProgresoCalculador({ ...base, tendencia });
    expect(r.valor_consumo).toBe(valor);
  });

  it('reescala los pesos cuando falta la dimensión emocional', () => {
    const r = PuntajeProgresoCalculador({
      ...base,
      distribucionEmocional: [],
    });
    // 100 × 0.5 + 70 × 0.5
    expect(r.puntaje).toBe(85);
    expect(r.valor_emocional).toBeNull();
    expect(r.pesos_utilizados).toEqual({ consumo: 0.5, adherencia: 0.5 });
    expect(r.indicadores_incluidos).toEqual(['CONSUMO', 'ADHERENCIA']);
    expect(r.observacion_calculo).toContain('DIMENSION_EMOCIONAL_SIN_DATOS');
  });

  it('excluye NO_SEGURO del indicador emocional', () => {
    const r = PuntajeProgresoCalculador({
      ...base,
      distribucionEmocional: [
        { categoria: 'NO_SEGURO', n_entradas: 5 },
        { categoria: 'NEUTRO', n_entradas: 2 },
      ],
    });
    expect(r.valor_emocional).toBe(60);
  });

  it('trata como sin datos una distribución solo con NO_SEGURO', () => {
    const r = PuntajeProgresoCalculador({
      ...base,
      distribucionEmocional: [{ categoria: 'NO_SEGURO', n_entradas: 4 }],
    });
    expect(r.valor_emocional).toBeNull();
    expect(r.observacion_calculo).toContain('DIMENSION_EMOCIONAL_SIN_DATOS');
  });

  it('excluye consumo y adherencia NO_CALCULADA y lo registra', () => {
    const r = PuntajeProgresoCalculador({
      ...base,
      tendencia: 'NO_CALCULADA',
      adherencia: null,
    });
    expect(r.puntaje).toBe(82.5);
    expect(r.pesos_utilizados).toEqual({ emocional: 1 });
    expect(r.observacion_calculo).toContain('CONSUMO');
    expect(r.observacion_calculo).toContain('ADHERENCIA');
  });

  it('es NO_CALCULADA con causa cuando faltan las tres dimensiones', () => {
    const r = PuntajeProgresoCalculador({
      ...base,
      tendencia: null,
      adherencia: null,
      distribucionEmocional: [],
    });
    expect(r.puntaje).toBeNull();
    expect(r.causa).toBe('INDICADORES_FUENTE_NO_DISPONIBLES');
    expect(r.indicadores_incluidos).toEqual([]);
  });

  it('normaliza los pesos que no suman 1 y lo registra', () => {
    const r = PuntajeProgresoCalculador({
      ...base,
      pesos: { consumo: 0.8, adherencia: 0.8, emocional: 0.4 },
    });
    expect(r.puntaje).toBe(84.5);
    expect(r.pesos_utilizados).toEqual({
      consumo: 0.4,
      adherencia: 0.4,
      emocional: 0.2,
    });
    expect(r.observacion_calculo).toContain('PESOS_NORMALIZADOS');
  });

  it.each([
    ['negativos', { consumo: -1, adherencia: 1, emocional: 1 }],
    ['en cero', { consumo: 0, adherencia: 0, emocional: 0 }],
    ['no numéricos', { consumo: Number.NaN, adherencia: 1, emocional: 1 }],
  ])('aplica los pesos por defecto si son %s', (_caso, pesos) => {
    const r = PuntajeProgresoCalculador({ ...base, pesos });
    expect(r.puntaje).toBe(84.5);
    expect(r.observacion_calculo).toContain('PESOS_POR_DEFECTO');
  });

  it('aplica la tabla por defecto si la configurada está vacía', () => {
    const r = PuntajeProgresoCalculador({ ...base, tablaEmocional: {} });
    expect(r.valor_emocional).toBe(82.5);
    expect(r.tabla_puntaje_utilizada).toEqual(PUNTAJE_EMOCIONAL_POR_DEFECTO);
    expect(r.observacion_calculo).toContain('TABLA_EMOCIONAL_POR_DEFECTO');
  });

  it('guarda la tabla de puntajes que se usó', () => {
    const tabla = { MOTIVADO: 90, NEUTRO: 50 };
    const r = PuntajeProgresoCalculador({
      ...base,
      tablaEmocional: tabla,
      distribucionEmocional: [{ categoria: 'MOTIVADO', n_entradas: 1 }],
    });
    expect(r.valor_emocional).toBe(90);
    expect(r.tabla_puntaje_utilizada).toEqual(tabla);
  });

  it('ignora categorías sin puntaje en la tabla', () => {
    const r = PuntajeProgresoCalculador({
      ...base,
      distribucionEmocional: [
        { categoria: 'DESCONOCIDA', n_entradas: 9 },
        { categoria: 'ANSIOSO', n_entradas: 1 },
      ],
    });
    expect(r.valor_emocional).toBe(20);
  });

  it('redondea a un decimal', () => {
    const r = PuntajeProgresoCalculador({
      ...base,
      tendencia: 'ESTABLE',
      adherencia: 33.3,
      distribucionEmocional: [{ categoria: 'TRISTE', n_entradas: 1 }],
    });
    // 20 + 13.32 + 6 = 39.32
    expect(r.puntaje).toBe(39.3);
  });

  it('conserva 0.0 como único dato de una unidad sin participación', () => {
    const r = PuntajeProgresoCalculador({
      ...base,
      tendencia: 'NO_CALCULADA',
      adherencia: 0,
      distribucionEmocional: [],
      sinParticipacion: true,
    });
    expect(r.puntaje).toBe(0);
    expect(r.causa).toBeNull();
    expect(r.observacion_calculo).toContain('UNIDAD_SIN_PARTICIPACION');
    expect(r.observacion_calculo).toContain('DIMENSION_EMOCIONAL_SIN_DATOS');
  });

  it('es determinista con los mismos datos', () => {
    expect(PuntajeProgresoCalculador(base)).toEqual(
      PuntajeProgresoCalculador({ ...base }),
    );
  });
});
