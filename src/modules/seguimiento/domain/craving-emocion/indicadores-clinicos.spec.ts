import { AsociacionEmocionCravingCalculador } from './asociacion-emocion-craving.calculador';
import {
  PromedioCravingUnidadCalculador,
  TendenciaCravingUnidadCalculador,
} from './craving-unidad.calculador';
import { DistribucionEmocionalCalculador } from './distribucion-emocional.calculador';
import type { EntradaEmocional, RegistroCraving } from './indicadores-clinicos';
import { PatronesCravingCalculador } from './patrones-craving.calculador';
import { agruparPeriodosCalendario } from './periodos-emocionales';

const entrada = (
  codigo: string | null,
  nivel: number | null = 3,
  deseo_no_seguro = false,
): EntradaEmocional => ({
  fecha: '2026-12-06',
  codigo,
  nivel,
  deseo_no_seguro,
  version_catalogo: 1,
  en_pausa: false,
});
const registro = (
  nivel: number,
  franja = 'TARDE',
  dia_semana = 'LUNES',
  fuente: RegistroCraving['fuente'] = 'DIARIO',
): RegistroCraving => ({
  nivel,
  franja,
  dia_semana,
  fuente,
  fecha: '2026-12-06',
  en_pausa: false,
});

describe('RF-60', () => {
  it.each([
    [[], 'DATOS_INSUFICIENTES'],
    [Array.from({ length: 4 }, () => registro(5)), 'DATOS_INSUFICIENTES'],
    [
      Array.from({ length: 5 }, () => registro(0)),
      'AUSENCIA_CRAVING_SIGNIFICATIVO',
    ],
  ])('distingue las causas funcionales con %j', (registros, causa) => {
    expect(PatronesCravingCalculador(registros, 2, 5)).toMatchObject({
      estado_calculo: 'NO_CALCULADA',
      causa,
      total_entradas_excluidas: 2,
    });
  });

  it('incluye chat normalizado y conserva empates entre grupos con tamaños distintos', () => {
    expect(
      PatronesCravingCalculador(
        [
          registro(5, 'NOCHE', 'DOMINGO'),
          registro(3, 'NOCHE', 'DOMINGO'),
          registro(4, 'MANANA', 'MARTES', 'CHAT'),
          registro(2),
          registro(1),
          { ...registro(1), franja: null },
        ],
        2,
        5,
      ),
    ).toEqual({
      patron_hora_pico: ['MANANA', 'NOCHE'],
      promedio_craving_hora_pico: 4,
      patron_dia_pico: ['DOMINGO', 'MARTES'],
      promedio_craving_dia_pico: 4,
      total_entradas_validas: 5,
      total_entradas_excluidas: 3,
      estado_calculo: 'CALCULADA',
      causa: null,
    });
  });
});

describe('RF-61', () => {
  it('reparte los residuos del redondeo y mantiene separados el estado emocional y el deseo', () => {
    const resultado = DistribucionEmocionalCalculador([
      entrada('TRISTE'),
      entrada('ANSIOSO', null, true),
      entrada('NO_SEGURO'),
      entrada(null),
    ]);
    expect(resultado.distribucion).toEqual([
      { categoria: 'ANSIOSO', n_entradas: 1, porcentaje: 33.4 },
      { categoria: 'NO_SEGURO', n_entradas: 1, porcentaje: 33.3 },
      { categoria: 'TRISTE', n_entradas: 1, porcentaje: 33.3 },
    ]);
    expect(
      resultado.distribucion.reduce(
        (s, c) => s + Math.round(c.porcentaje * 10),
        0,
      ),
    ).toBe(1000);
    expect(resultado.estado_predominante).toEqual(['ANSIOSO', 'TRISTE']);
    expect(resultado.total_entradas_excluidas).toBe(1);
  });

  it.each([
    [[], 'DATOS_INSUFICIENTES', []],
    [
      [entrada('NO_SEGURO')],
      'SIN_CATEGORIAS_DEFINIDAS',
      [{ categoria: 'NO_SEGURO', n_entradas: 1, porcentaje: 100 }],
    ],
  ])(
    'conserva la distribución aunque no haya moda',
    (entradas, causa, distribucion) => {
      expect(DistribucionEmocionalCalculador(entradas)).toMatchObject({
        causa_predominante: causa,
        distribucion,
        estado_predominante: [],
      });
    },
  );

  it('mantiene la procedencia de los códigos usados en distintas versiones del catálogo', () => {
    expect(
      DistribucionEmocionalCalculador([
        entrada('ANSIOSO'),
        { ...entrada('ANSIOSO'), version_catalogo: 2 },
      ]),
    ).toMatchObject({
      distribucion: [{ categoria: 'ANSIOSO', n_entradas: 2, porcentaje: 100 }],
      conteos_por_version_catalogo: { ANSIOSO: { 1: 1, 2: 1 } },
    });
  });

  it.each([
    ['DIARIO', ['2026-12-07', '2026-12-06']],
    ['SEMANAL', ['2026-12-07', '2026-11-30']],
    ['MENSUAL', ['2026-12']],
  ] as const)('agrupa en calendario local por %s', (periodo, claves) => {
    expect([
      ...agruparPeriodosCalendario(
        [entrada('TRISTE')],
        '2026-12-07',
        periodo,
      ).keys(),
    ]).toEqual(claves);
  });
});

describe('RF-62', () => {
  it('promedia ambas fuentes sin convertir de nuevo el nivel del chat', () => {
    expect(
      PromedioCravingUnidadCalculador(
        [registro(2), registro(4.2, 'TARDE', 'LUNES', 'CHAT')],
        1,
      ),
    ).toEqual({
      promedio: 3.1,
      causa_promedio: null,
      n_diario: 1,
      n_chat: 1,
      total_registros: 2,
      total_entradas_excluidas: 1,
    });
  });

  it.each([
    [5, null, 'NO_CALCULADA', null, 'PERIODO_SIN_REFERENCIA'],
    [null, 3, 'NO_CALCULADA', null, 'DATOS_INSUFICIENTES'],
    [3.3, 3, 'INCREMENTO', 10, null],
    [2.7, 3, 'REDUCCION', -10, null],
    [3.29, 3, 'ESTABLE', 9.7, null],
    [0, 0, 'ESTABLE', 0, null],
    [1, 0, 'INCREMENTO', null, null],
  ])(
    'calcula la tendencia de %s frente a %s',
    (actual, anterior, tendencia, variacion, causa) => {
      expect(TendenciaCravingUnidadCalculador(actual, anterior, 10)).toEqual({
        tendencia,
        variacion_porcentual: variacion,
        causa_tendencia: causa,
      });
    },
  );
});

describe('RF-64', () => {
  it('redondea mitades hacia arriba y registra las exclusiones y el mínimo', () => {
    const historial = [
      ...Array.from({ length: 7 }, () => entrada('TRISTE', 2)),
      entrada('TRISTE', 3),
      entrada('NO_SEGURO', 5),
      entrada('ANSIOSO', null, true),
    ];
    expect(AsociacionEmocionCravingCalculador(historial, 5)).toMatchObject({
      promedio_por_categoria: {
        TRISTE: { promedio_craving: 2.13, n_entradas_categoria: 8 },
      },
      categoria_mayor: ['TRISTE'],
      minimo_utilizado: 5,
      total_entradas_excluidas: 2,
      observacion: 'La asociación se basa en una sola categoría emocional.',
    });
    expect(AsociacionEmocionCravingCalculador(historial, 9)).toMatchObject({
      promedio_por_categoria: {},
      causa: 'DATOS_INSUFICIENTES',
      minimo_utilizado: 9,
    });
  });

  it('incluye todas las categorías empatadas como máximo', () => {
    expect(
      AsociacionEmocionCravingCalculador(
        [
          entrada('ANSIOSO', 3),
          entrada('ANSIOSO', 5),
          entrada('TRISTE', 4),
          entrada('IRRITABLE', 2),
          entrada('IRRITABLE', 1),
        ],
        5,
      ),
    ).toMatchObject({
      categoria_mayor: ['ANSIOSO', 'TRISTE'],
      promedio_maximo: 4,
      observacion: null,
    });
  });
});
