import {
  FrecuenciaConsumoCalculador,
  diaColombia,
  type ReporteConsumo,
  type UnidadConsumo,
} from './frecuencia-consumo.calculador';
import { TendenciaConsumoCalculador } from './tendencia-consumo.calculador';

const unidad: UnidadConsumo = {
  id_unidad_temporal: 'u1',
  nombre_unidad: 'Semana 1',
  orden_unidad: 1,
  inicio: '2026-12-01',
  fin: '2026-12-07',
};
const reporte = (
  valor: number,
  fecha: string,
  hora = '10:00:00',
  extra: Partial<ReporteConsumo> = {},
): ReporteConsumo => ({
  fecha,
  valor,
  capturado: new Date(`${fecha}T${hora}-05:00`),
  id_sesion: `s-${valor}`,
  id_interaccion: `i-${valor}`,
  id_unidad_temporal: 'u1',
  estado_unidad: 'ASIGNADA',
  fuera_de_rango: false,
  unidad_terminada: false,
  ...extra,
});

describe('FrecuenciaConsumoCalculador RF-57_v1.3', () => {
  it('cuenta un solo reporte por día, preserva el cero y usa solo los días reportados', () => {
    const datos = [
      reporte(0, '2026-12-01', '12:00:00'),
      reporte(9, '2026-12-01'),
      reporte(3, '2026-12-02'),
    ];
    const salida = FrecuenciaConsumoCalculador(
      datos,
      [unidad],
      50,
      '2026-12-05',
    );
    expect(salida.diarias).toMatchObject([
      { valor: 0, tipo_reporte: 'EXPLICITO_CERO', multiples_reportes: true },
      {
        valor: 3,
        tipo_reporte: 'EXPLICITO_POSITIVO',
        multiples_reportes: false,
      },
    ]);
    expect(salida.frecuencias).toMatchObject([
      {
        promedio: 1.5,
        dias_reportados: 2,
        dias_sin_reporte: 3,
        estado: 'CALCULADA',
      },
    ]);
    expect(salida.contradictorios).toEqual(['2026-12-01']);
    expect(
      FrecuenciaConsumoCalculador(
        [...datos].reverse(),
        [unidad],
        50,
        '2026-12-05',
      ),
    ).toEqual(salida);
  });

  it('el día del cambio de unidad cuenta para las dos, cada una con sus reportes', () => {
    const termina = { ...unidad, inicio: '2026-12-01', fin: '2026-12-07' };
    const sigue: UnidadConsumo = {
      ...unidad,
      id_unidad_temporal: 'u2',
      orden_unidad: 2,
      inicio: '2026-12-08',
      fin: '2026-12-14',
    };
    // La unidad 1 termina el 8 a las 18:57.
    const salida = FrecuenciaConsumoCalculador(
      [
        reporte(4, '2026-12-07'),
        reporte(2, '2026-12-08', '10:00:00'),
        reporte(9, '2026-12-08', '21:00:00', { id_unidad_temporal: 'u2' }),
      ],
      [termina, sigue],
      50,
      '2026-12-08',
    );
    expect(salida.frecuencias).toMatchObject([
      { promedio: 3, dias_reportados: 2, dias_sin_reporte: 6 },
      { promedio: 9, dias_reportados: 1, dias_sin_reporte: 0 },
    ]);
    // La tabla diaria conserva una fila por día: la del reporte más reciente.
    expect(salida.diarias).toMatchObject([
      { fecha: '2026-12-07', valor: 4 },
      { fecha: '2026-12-08', valor: 9, id_unidad_temporal: 'u2' },
    ]);
  });

  it('descarta la frecuencia respondida con la unidad de la pregunta ya terminada', () => {
    const siguiente: UnidadConsumo = {
      ...unidad,
      id_unidad_temporal: 'u2',
      orden_unidad: 2,
      inicio: '2026-12-08',
      fin: '2026-12-14',
    };
    const tarde = { id_unidad_temporal: 'u2', unidad_terminada: true };
    const salida = FrecuenciaConsumoCalculador(
      [
        reporte(2, '2026-12-03'),
        reporte(9, '2026-12-09', '10:00:00', tarde),
        reporte(4, '2026-12-10', '10:00:00', { id_unidad_temporal: 'u2' }),
      ],
      [unidad, siguiente],
      50,
      '2026-12-12',
    );
    expect(salida.diarias.map((d) => d.valor)).toEqual([2, 4]);
    expect(salida.frecuencias.map((f) => f.promedio)).toEqual([2, 4]);
    expect(salida.excluidos).toEqual([]);
  });

  it('excluye el rango inválido y distingue NO_CALCULADA de promedio cero', () => {
    const datos = [
      reporte(51, '2026-12-01'),
      reporte(-1, '2026-12-02'),
      reporte(4, '2026-12-03', '10:00:00', { fuera_de_rango: true }),
    ];
    const salida = FrecuenciaConsumoCalculador(
      datos,
      [unidad],
      50,
      '2026-12-05',
    );
    expect(salida.excluidos).toHaveLength(3);
    expect(salida.diarias).toEqual([]);
    expect(salida.frecuencias).toMatchObject([
      {
        promedio: null,
        dias_reportados: 0,
        dias_sin_reporte: 5,
        excluidos: 3,
        estado: 'NO_CALCULADA',
      },
    ]);
  });

  it('agrupa por unidad RF-55 y usa los límites de Colombia', () => {
    const u2 = {
      ...unidad,
      id_unidad_temporal: 'u2',
      orden_unidad: 2,
      inicio: '2026-12-08',
      fin: '2026-12-14',
    };
    const datos = [
      reporte(50, '2026-12-08'),
      reporte(0, '2026-12-09', '10:00:00', { id_unidad_temporal: 'u2' }),
    ];
    const salida = FrecuenciaConsumoCalculador(
      datos,
      [unidad, u2],
      50,
      '2026-12-09',
    );
    expect(salida.frecuencias).toMatchObject([
      { promedio: 50 },
      { promedio: 0 },
    ]);
    expect(diaColombia(new Date('2026-12-08T04:59:59Z'))).toBe('2026-12-07');
    expect(diaColombia(new Date('2026-12-08T05:00:00Z'))).toBe('2026-12-08');
  });
});

describe('TendenciaConsumoCalculador RF-58_v2.1', () => {
  it.each([
    [9, 10, 'REDUCCION', -10],
    [11, 10, 'INCREMENTO', 10],
    [9.01, 10, 'ESTABLE', -9.9],
    [10.99, 10, 'ESTABLE', 9.9],
    [0, 0, 'ESTABLE', 0],
    [4, 0, 'INCREMENTO', null],
    [0, 2, 'REDUCCION', -100],
    [1.5, 4.2, 'REDUCCION', -64.3],
  ])(
    'clasifica actual %s y anterior %s como %s',
    (actual, anterior, valor, variacion_porcentual) => {
      expect(TendenciaConsumoCalculador(actual, anterior, false, 10)).toEqual({
        valor,
        variacion_porcentual,
        origen_referencia: 'UNIDAD_ANTERIOR',
        causa: null,
      });
    },
  );

  it('distingue la línea base ausente de una unidad anterior sin reporte', () => {
    expect(TendenciaConsumoCalculador(3, null, true, 10)).toMatchObject({
      valor: 'NO_CALCULADA',
      origen_referencia: 'LINEA_BASE',
      causa: 'PERIODO_SIN_REFERENCIA',
    });
    expect(TendenciaConsumoCalculador(3, null, false, 10)).toMatchObject({
      valor: 'NO_CALCULADA',
      origen_referencia: 'UNIDAD_ANTERIOR',
      causa: 'DATOS_INSUFICIENTES',
    });
    expect(TendenciaConsumoCalculador(null, 3, true, 10)).toMatchObject({
      valor: 'NO_CALCULADA',
      causa: 'DATOS_INSUFICIENTES',
    });
  });
});
