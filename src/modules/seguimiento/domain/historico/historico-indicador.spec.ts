import {
  construirHistorico,
  MENSAJE_CIERRE_PENDIENTE,
  MENSAJE_SIN_HISTORICO,
  MENSAJE_UNIDAD_EN_CURSO,
  type UnidadHistorica,
} from './historico-indicador';

const NINGUNA: ReadonlySet<string> = new Set();

const unidad = (extra: Partial<UnidadHistorica> = {}): UnidadHistorica => ({
  id_unidad_temporal: 'u1',
  orden_unidad: 1,
  nombre_unidad: 'Semana 1',
  inicio: '2026-11-16',
  fin: '2026-11-22',
  cerrada: true,
  cronograma_vigente: true,
  puntaje: 68,
  causa_puntaje: null,
  nivel: 'AVANZADO',
  sin_participacion: false,
  tendencia: 'REDUCCION',
  adherencia: 80.5,
  causa_adherencia: null,
  frecuencia: 12.5,
  causa_frecuencia: null,
  craving: 2.75,
  causa_craving: null,
  racha_al_cierre: 3,
  distribucion: [
    { codigo: 'ANSIOSO', etiqueta: 'Ansioso', porcentaje: 60 },
    { codigo: 'NEUTRO', etiqueta: 'Neutro', porcentaje: 40 },
  ],
  estados_predominantes: ['ANSIOSO'],
  causa_emocional: null,
  alertas: [],
  ...extra,
});

const enCurso = (extra: Partial<UnidadHistorica> = {}) =>
  unidad({
    id_unidad_temporal: 'u2',
    orden_unidad: 2,
    nombre_unidad: 'Semana 2',
    inicio: '2026-11-23',
    fin: '2026-11-29',
    cerrada: false,
    puntaje: null,
    nivel: null,
    adherencia: 71.9,
    ...extra,
  });

describe('construirHistorico (RF-71, RF-76)', () => {
  it('ordena por unidad y entrega definitivo y provisional con su mensaje', () => {
    const { unidades, mensaje } = construirHistorico(
      'ADHERENCIA',
      [enCurso(), unidad()],
      NINGUNA,
    );
    expect(mensaje).toBeNull();
    expect(unidades).toEqual([
      {
        id_unidad_temporal: 'u1',
        orden_unidad: 1,
        nombre_unidad: 'Semana 1',
        fecha_inicio_unidad: '2026-11-16',
        fecha_fin_unidad: '2026-11-22',
        valor: 80.5,
        tipo_valor: 'DEFINITIVO',
        estado: 'CALCULADA',
        causa: null,
        mensaje: null,
      },
      expect.objectContaining({
        id_unidad_temporal: 'u2',
        valor: 71.9,
        tipo_valor: 'PROVISIONAL',
        estado: 'CALCULADA',
        mensaje: MENSAJE_UNIDAD_EN_CURSO,
      }),
    ]);
  });

  it('una unidad cerrada sin puntaje aparece con estado y causa', () => {
    const { unidades } = construirHistorico(
      'PROGRESO',
      [
        unidad({
          puntaje: null,
          nivel: 'NO_CLASIFICABLE',
          causa_puntaje: 'INDICADORES_FUENTE_NO_DISPONIBLES',
        }),
      ],
      NINGUNA,
    );
    expect(unidades[0]).toMatchObject({
      valor: null,
      estado: 'NO_CALCULADA',
      causa: 'INDICADORES_FUENTE_NO_DISPONIBLES',
      nivel: null,
    });
  });

  it('sin participación no se presenta como un nivel', () => {
    const { unidades } = construirHistorico(
      'PROGRESO',
      [unidad({ puntaje: 0, nivel: 'INICIAL', sin_participacion: true })],
      NINGUNA,
    );
    expect(unidades[0]).toMatchObject({
      valor: 0,
      nivel: null,
      sin_participacion: true,
    });
  });

  it('el progreso de la unidad en curso queda NO_CALCULADA', () => {
    const { unidades } = construirHistorico('PROGRESO', [enCurso()], NINGUNA);
    expect(unidades).toEqual([]);

    const conCerrada = construirHistorico(
      'PROGRESO',
      [unidad(), enCurso()],
      NINGUNA,
    );
    expect(conCerrada.unidades[1]).toMatchObject({
      valor: null,
      estado: 'NO_CALCULADA',
      causa: 'UNIDAD_EN_CURSO',
      mensaje: MENSAJE_UNIDAD_EN_CURSO,
    });
  });

  it('una unidad terminada sin cierre se marca como cierre pendiente', () => {
    const { unidades } = construirHistorico(
      'PROGRESO',
      [unidad(), enCurso({ inicio: '2026-11-09', fin: '2026-11-15' })],
      new Set(['u2']),
    );
    expect(unidades[1]).toMatchObject({
      causa: 'CIERRE_PENDIENTE',
      mensaje: MENSAJE_CIERRE_PENDIENTE,
      tipo_valor: 'PROVISIONAL',
    });
  });

  it('CONSUMO entrega el promedio de frecuencia y la tendencia', () => {
    const { unidades } = construirHistorico(
      'CONSUMO',
      [unidad(), enCurso({ frecuencia: null, tendencia: null })],
      NINGUNA,
    );
    expect(unidades[0]).toMatchObject({ valor: 12.5, tendencia: 'REDUCCION' });
    expect(unidades[1]).toMatchObject({
      valor: null,
      causa: 'DATOS_INSUFICIENTES',
      tendencia: 'NO_CALCULADA',
    });
  });

  it('CRAVING entrega el promedio y su causa cuando falta', () => {
    const { unidades } = construirHistorico(
      'CRAVING',
      [
        unidad(),
        unidad({
          id_unidad_temporal: 'u3',
          orden_unidad: 3,
          craving: null,
          causa_craving: 'AUSENCIA_CRAVING_SIGNIFICATIVO',
        }),
      ],
      NINGUNA,
    );
    expect(unidades.map((u) => u.valor)).toEqual([2.75, null]);
    expect(unidades[1].causa).toBe('AUSENCIA_CRAVING_SIGNIFICATIVO');
  });

  it('ESTADO_EMOCIONAL no usa número: entrega predominantes y distribución', () => {
    const { unidades } = construirHistorico(
      'ESTADO_EMOCIONAL',
      [unidad()],
      NINGUNA,
    );
    expect(unidades[0]).toMatchObject({
      valor: null,
      estado: 'CALCULADA',
      estados_predominantes: [{ codigo: 'ANSIOSO', etiqueta: 'Ansioso' }],
      distribucion: [
        { codigo: 'ANSIOSO', etiqueta: 'Ansioso', porcentaje: 60 },
        { codigo: 'NEUTRO', etiqueta: 'Neutro', porcentaje: 40 },
      ],
    });
  });

  it('ultimas recorta a las N más recientes, contando la actual', () => {
    const filas = [1, 2, 3, 4, 5].map((n) =>
      unidad({ id_unidad_temporal: `u${n}`, orden_unidad: n }),
    );
    const { unidades } = construirHistorico('ADHERENCIA', filas, NINGUNA, 2);
    expect(unidades.map((u) => u.orden_unidad)).toEqual([4, 5]);
  });

  it('las unidades de un cronograma anterior van antes, aunque su orden sea mayor', () => {
    const anterior = (id: string, orden_unidad: number, inicio: string) =>
      unidad({
        id_unidad_temporal: id,
        orden_unidad,
        inicio,
        cronograma_vigente: false,
      });
    const { unidades } = construirHistorico(
      'ADHERENCIA',
      [
        unidad({ id_unidad_temporal: 'vigente' }),
        anterior('vieja-2', 2, '2026-09-08'),
        anterior('vieja-8', 8, '2026-10-20'),
      ],
      NINGUNA,
      2,
    );
    expect(unidades.map((u) => u.id_unidad_temporal)).toEqual([
      'vieja-8',
      'vigente',
    ]);
  });

  it('sin histórico responde unidades [] con mensaje funcional', () => {
    expect(construirHistorico('ADHERENCIA', [], NINGUNA)).toEqual({
      indicador: 'ADHERENCIA',
      unidades: [],
      mensaje: MENSAJE_SIN_HISTORICO,
    });
    expect(
      construirHistorico('ADHERENCIA', [enCurso({ adherencia: null })], NINGUNA)
        .unidades,
    ).toEqual([]);
  });

  it('no expone racha, alertas ni campos de otros indicadores', () => {
    const { unidades } = construirHistorico('ADHERENCIA', [unidad()], NINGUNA);
    expect(unidades[0]).not.toHaveProperty('alertas');
    expect(unidades[0]).not.toHaveProperty('racha_al_cierre');
    expect(unidades[0]).not.toHaveProperty('craving');
  });
});
