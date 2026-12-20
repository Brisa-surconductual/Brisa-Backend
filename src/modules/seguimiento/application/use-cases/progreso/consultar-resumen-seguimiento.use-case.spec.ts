import type {
  LecturaRacha,
  RachaRepository,
} from '../../ports/racha.repository';
import type { LecturaResumen } from '../../ports/resumen-seguimiento.repository';
import type {
  ProgresoRepository,
  UltimoCierre,
} from '../../ports/progreso.repository';
import { ConsultarResumenSeguimientoUseCase } from './consultar-resumen-seguimiento.use-case';

const AHORA = new Date('2026-12-10T15:00:00Z');
const FECHA = new Date('2026-12-09T10:00:00Z');
const ok = { estado: 'ACTUALIZADO' as const, fecha_ultimo_calculo: FECHA };

const racha: LecturaRacha = {
  racha_activa: 5,
  estado_racha: 'ACTIVA',
  maximo_historico_racha: 9,
  fecha_ultimo_consumo: null,
  fecha_ultima_ruptura: null,
  causa_ultima_ruptura: null,
  estado_indicador: 'ACTUALIZADO',
  fecha_ultimo_calculo: FECHA,
};
const sinRacha: LecturaRacha = {
  ...racha,
  racha_activa: 0,
  estado_racha: 'SIN_RACHA',
  maximo_historico_racha: 0,
  estado_indicador: 'DESACTUALIZADO',
  fecha_ultimo_calculo: null,
};
const completo: LecturaResumen = {
  tendencia: { valor: 'REDUCCION', tipo_valor: 'PROVISIONAL' },
  adherencia: { indice: 71.9, tipo_valor: 'PROVISIONAL' },
  emocional: [{ codigo: 'ANSIOSO', etiqueta: 'Ansioso' }],
  estados: {
    TENDENCIA_CONSUMO: ok,
    ADHERENCIA_GLOBAL: {
      estado: 'DESACTUALIZADO',
      fecha_ultimo_calculo: FECHA,
    },
    DISTRIBUCION_EMOCIONAL: ok,
    NIVEL_PROGRESO: ok,
    RETROALIMENTACION: ok,
  },
};
const vacio: LecturaResumen = {
  tendencia: null,
  adherencia: null,
  emocional: [],
  estados: {},
};
const cierre: UltimoCierre = {
  id_unidad_temporal: 'u1',
  nombre_unidad: 'Semana 1',
  orden_unidad: 1,
  fecha_cierre: '2026-12-08T05:00:00.000Z',
  puntaje: 68,
  causa: null,
  nivel: 'AVANZADO',
  sin_participacion: false,
  retroalimentacion: {
    mensaje: 'Vas por buen camino',
    version_plantilla: 1,
    provisional: true,
  },
  logros: [],
};
const unidades = [
  {
    id_unidad_temporal: 'u1',
    nombre_unidad: 'Semana 1',
    orden_unidad: 1,
    inicio: '2026-12-01',
    fin: '2026-12-07',
    inicio_instante: new Date('2026-12-01T00:00:00-05:00'),
    fin_instante: new Date('2026-12-08T18:57:00-05:00'),
  },
  {
    id_unidad_temporal: 'u2',
    nombre_unidad: 'Semana 2',
    orden_unidad: 2,
    inicio: '2026-12-08',
    fin: '2026-12-14',
    inicio_instante: new Date('2026-12-08T18:57:00-05:00'),
    fin_instante: new Date('2026-12-15T18:57:00-05:00'),
  },
];

function preparar(
  datos: Record<
    string,
    {
      racha: LecturaRacha;
      resumen: LecturaResumen;
      cierre: UltimoCierre | null;
    }
  >,
) {
  const consultados: string[] = [];
  const por = (id: string) => {
    consultados.push(id);
    return datos[id];
  };
  const caso = new ConsultarResumenSeguimientoUseCase(
    {
      leer: (id: string) => Promise.resolve(por(id).racha),
    } as unknown as RachaRepository,
    {
      leer: (id: string) => Promise.resolve(por(id).resumen),
    },
    {
      ultimoCierre: (id: string) => Promise.resolve(por(id).cierre),
    } as unknown as ProgresoRepository,
    { listar: () => Promise.resolve(unidades) } as never,
  );
  return { caso, consultados };
}

describe('ConsultarResumenSeguimientoUseCase (RF-73, RF-81)', () => {
  it('el día del cambio, la unidad actual es la que aún no ha terminado', async () => {
    const { caso } = preparar({ a: { racha, resumen: completo, cierre } });
    const antes = await caso.execute(
      'a',
      new Date('2026-12-08T10:00:00-05:00'),
    );
    expect(antes.unidad_actual?.id_unidad_temporal).toBe('u1');
    const despues = await caso.execute(
      'a',
      new Date('2026-12-08T18:57:00-05:00'),
    );
    expect(despues.unidad_actual?.id_unidad_temporal).toBe('u2');
  });

  it('arma el resumen con cada indicador, su estado y la fecha del último cálculo', async () => {
    const { caso } = preparar({ a: { racha, resumen: completo, cierre } });
    const r = await caso.execute('a', AHORA);
    expect(r.unidad_actual).toEqual({
      id_unidad_temporal: 'u2',
      nombre_unidad: 'Semana 2',
      orden_unidad: 2,
    });
    expect(r.racha).toEqual({
      disponible: true,
      valor: 5,
      maximo_historico: 9,
      estado_racha: 'ACTIVA',
      estado_indicador: 'ACTUALIZADO',
      fecha_ultimo_calculo: FECHA.toISOString(),
    });
    expect(r.tendencia_consumo).toMatchObject({
      disponible: true,
      valor: 'REDUCCION',
      tipo_valor: 'PROVISIONAL',
    });
    expect(r.adherencia).toMatchObject({
      disponible: true,
      valor: 71.9,
      tipo_valor: 'PROVISIONAL',
      estado_indicador: 'DESACTUALIZADO',
    });
    expect(r.estado_emocional_predominante).toMatchObject({
      disponible: true,
      valor: [{ codigo: 'ANSIOSO', etiqueta: 'Ansioso' }],
    });
    expect(r.ultimo_progreso).toMatchObject({
      disponible: true,
      id_unidad_temporal: 'u1',
      puntaje: 68,
      nivel: 'AVANZADO',
      sin_participacion: false,
    });
    expect(r.retroalimentacion).toMatchObject({
      disponible: true,
      id_unidad_temporal: 'u1',
      mensaje: 'Vas por buen camino',
      version_plantilla: 1,
      provisional: true,
    });
    expect(r.fecha_generacion).toBe(AHORA.toISOString());
  });

  it('un usuario no ve datos de otro: todas las lecturas reciben solo su id', async () => {
    const otro = {
      ...completo,
      tendencia: { valor: 'INCREMENTO', tipo_valor: 'DEFINITIVO' as const },
    };
    const { caso, consultados } = preparar({
      a: { racha, resumen: completo, cierre },
      b: { racha: sinRacha, resumen: otro, cierre: null },
    });
    const a = await caso.execute('a', AHORA);
    const b = await caso.execute('b', AHORA);
    expect(a.tendencia_consumo.valor).toBe('REDUCCION');
    expect(b.tendencia_consumo.valor).toBe('INCREMENTO');
    expect(b.racha.valor).toBe(0);
    expect(b.ultimo_progreso.disponible).toBe(false);
    expect(new Set(consultados)).toEqual(new Set(['a', 'b']));
  });

  it('un indicador sin datos va como disponible:false, con estado y fecha nulos', async () => {
    const { caso } = preparar({
      a: { racha: sinRacha, resumen: vacio, cierre: null },
    });
    const r = await caso.execute('a', AHORA);
    expect(r.racha).toMatchObject({
      disponible: false,
      valor: 0,
      estado_indicador: 'DESACTUALIZADO',
      fecha_ultimo_calculo: null,
    });
    expect(r.tendencia_consumo).toEqual({
      disponible: false,
      valor: 'NO_CALCULADA',
      tipo_valor: null,
      estado_indicador: 'DESACTUALIZADO',
      fecha_ultimo_calculo: null,
    });
    expect(r.adherencia).toMatchObject({
      disponible: false,
      valor: null,
      tipo_valor: null,
    });
    expect(r.estado_emocional_predominante).toMatchObject({
      disponible: false,
      valor: [],
    });
    expect(r.ultimo_progreso).toEqual(
      expect.objectContaining({
        disponible: false,
        puntaje: null,
        nivel: null,
      }),
    );
    expect(r.retroalimentacion).toEqual(
      expect.objectContaining({ disponible: false, mensaje: null }),
    );
  });

  it('la tendencia NO_CALCULADA se entrega como valor permitido y no disponible', async () => {
    const { caso } = preparar({
      a: {
        racha,
        resumen: {
          ...completo,
          tendencia: { valor: 'NO_CALCULADA', tipo_valor: 'PROVISIONAL' },
        },
        cierre,
      },
    });
    const r = await caso.execute('a', AHORA);
    expect(r.tendencia_consumo).toMatchObject({
      disponible: false,
      valor: 'NO_CALCULADA',
      tipo_valor: 'PROVISIONAL',
    });
  });

  it('una adherencia sin índice no está disponible', async () => {
    const { caso } = preparar({
      a: {
        racha,
        resumen: {
          ...completo,
          adherencia: { indice: null, tipo_valor: 'PROVISIONAL' },
        },
        cierre,
      },
    });
    expect((await caso.execute('a', AHORA)).adherencia).toMatchObject({
      disponible: false,
      valor: null,
    });
  });

  it('la unidad sin participación se informa con la marca y sin nivel', async () => {
    const sin: UltimoCierre = {
      ...cierre,
      puntaje: 0,
      nivel: null,
      sin_participacion: true,
    };
    const { caso } = preparar({ a: { racha, resumen: completo, cierre: sin } });
    expect((await caso.execute('a', AHORA)).ultimo_progreso).toMatchObject({
      disponible: true,
      puntaje: 0,
      nivel: null,
      sin_participacion: true,
    });
  });

  it('sin unidad vigente hoy, unidad_actual es null', async () => {
    const { caso } = preparar({ a: { racha, resumen: completo, cierre } });
    expect(
      (await caso.execute('a', new Date('2027-01-20T15:00:00Z'))).unidad_actual,
    ).toBeNull();
  });
});
