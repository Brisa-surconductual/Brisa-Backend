import type { ReporteConsumo } from '../../domain/consumo/frecuencia-consumo.calculador';
import type { ResultadoRacha } from '../../domain/racha/racha.calculador';
import type { ConsumoRepository } from '../ports/consumo.repository';
import type { RachaRepository, TrazaRacha } from '../ports/racha.repository';
import type { UnidadesConsumoService } from '../services/unidades-consumo.service';
import { CalcularRachaUseCase } from './calcular-racha.use-case';

const reporte = (fecha: string, valor: number, extra = {}): ReporteConsumo => ({
  fecha,
  valor,
  capturado: new Date(`${fecha}T10:00:00-05:00`),
  id_sesion: `s-${fecha}`,
  id_interaccion: `i-${fecha}`,
  id_unidad_temporal: 'u1',
  estado_unidad: 'ASIGNADA',
  fuera_de_rango: false,
  unidad_terminada: false,
  ...extra,
});

function preparar(opciones: {
  reportes?: ReporteConsumo[];
  dias?: string[];
  maximo?: number;
  inicio?: string | null;
  ausencia?: number;
}) {
  const guardados: { resultado: ResultadoRacha; traza: TrazaRacha }[] = [];
  const repositorio = {
    obtenerMaximo: jest.fn().mockResolvedValue(opciones.maximo ?? 0),
    guardar: jest.fn(
      (
        _id: string,
        _ahora: Date,
        resultado: ResultadoRacha,
        traza: TrazaRacha,
      ) => {
        guardados.push({ resultado, traza });
        return Promise.resolve({ senalesNuevas: resultado.senales.length });
      },
    ),
  } as unknown as RachaRepository;
  const caso = new CalcularRachaUseCase(
    repositorio,
    {
      obtenerReportes: jest.fn().mockResolvedValue(opciones.reportes ?? []),
    } as unknown as ConsumoRepository,
    {
      diasConInteraccion: jest.fn().mockResolvedValue(opciones.dias ?? []),
      instantesConInteraccion: jest.fn(),
    },
    {
      listar: jest
        .fn()
        .mockResolvedValue(
          opciones.inicio === null
            ? []
            : [{ inicio: opciones.inicio ?? '2026-12-01', fin: '2026-12-31' }],
        ),
    } as unknown as UnidadesConsumoService,
    {
      obtenerSnapshot: jest.fn().mockResolvedValue({
        RANGO_FRECUENCIA_DIARIA: 50,
        AUSENCIA_RUPTURA_RACHA: opciones.ausencia ?? 2,
      }),
    },
  );
  return { caso, guardados, repositorio };
}

describe('CalcularRachaUseCase', () => {
  it('declara el indicador RACHA para el motor de RF-56', () => {
    expect(preparar({}).caso.indicadores).toEqual(['RACHA']);
  });

  it('usa el día de UTC-5 de `ahora`, no el del servidor', async () => {
    const { caso, guardados } = preparar({
      reportes: [reporte('2026-12-01', 0)],
      dias: ['2026-12-01'],
    });
    // 03:00 UTC del 3 de diciembre es todavía el 2 en Colombia.
    await caso.calcular('u1', ['RACHA'], new Date('2026-12-03T03:00:00Z'));
    expect(guardados[0].resultado.ultimo_dia_evaluado).toBe('2026-12-01');
    expect(guardados[0].traza.referencia_datos_fuente.fecha_calculo).toBe(
      '2026-12-02',
    );
  });

  it('un reporte fuera de rango no cuenta como consumo: el día es interacción', async () => {
    const { caso, guardados } = preparar({
      reportes: [reporte('2026-12-01', 0), reporte('2026-12-02', 80)],
      dias: ['2026-12-01', '2026-12-02'],
    });
    await caso.calcular('u1', ['RACHA'], new Date('2026-12-04T12:00:00-05:00'));
    expect(guardados[0].resultado).toMatchObject({
      racha_activa: 1,
      causa_ultima_ruptura: null,
    });
  });

  it('con varios reportes en un día usa el más reciente', async () => {
    const { caso, guardados } = preparar({
      reportes: [
        reporte('2026-12-01', 3, {
          capturado: new Date('2026-12-01T09:00:00-05:00'),
          id_interaccion: 'a',
        }),
        reporte('2026-12-01', 0, {
          capturado: new Date('2026-12-01T20:00:00-05:00'),
          id_interaccion: 'b',
        }),
      ],
      dias: ['2026-12-01'],
    });
    await caso.calcular('u1', ['RACHA'], new Date('2026-12-02T12:00:00-05:00'));
    expect(guardados[0].resultado.racha_activa).toBe(1);
  });

  it('toma de RF-79 los días de ausencia y los guarda como parámetros usados', async () => {
    const { caso, guardados } = preparar({
      reportes: [reporte('2026-12-01', 0)],
      dias: ['2026-12-01'],
      ausencia: 3,
    });
    await caso.calcular('u1', ['RACHA'], new Date('2026-12-04T12:00:00-05:00'));
    expect(guardados[0].resultado).toMatchObject({
      racha_activa: 1,
      estado_racha: 'EN_PAUSA',
    });
    expect(guardados[0].traza.parametros_usados).toMatchObject({
      AUSENCIA_RUPTURA_RACHA: 3,
    });
  });

  it('pasa el máximo previo para que nunca baje', async () => {
    const { caso, guardados } = preparar({
      reportes: [reporte('2026-12-01', 4)],
      dias: ['2026-12-01'],
      maximo: 9,
    });
    await caso.calcular('u1', ['RACHA'], new Date('2026-12-02T12:00:00-05:00'));
    expect(guardados[0].resultado.maximo_historico_racha).toBe(9);
  });

  it('sin cronograma no evalúa ningún día', async () => {
    const { caso, guardados } = preparar({ inicio: null });
    await caso.calcular('u1', ['RACHA'], new Date('2026-12-04T12:00:00-05:00'));
    expect(guardados[0].resultado).toMatchObject({
      racha_activa: 0,
      ultimo_dia_evaluado: null,
    });
  });

  it('informa ACTUALIZADO con la versión y la evidencia de la bitácora', async () => {
    const { caso } = preparar({
      reportes: [reporte('2026-12-01', 0)],
      dias: ['2026-12-01'],
      ausencia: 3,
    });
    const r = await caso.calcular(
      'u1',
      ['RACHA'],
      new Date('2026-12-04T12:00:00-05:00'),
    );
    expect(r.indicadores).toMatchObject([
      {
        indicador: 'RACHA',
        estado: 'ACTUALIZADO',
        version: 'RF-59_v2.3',
        evidencia: { senales_nuevas: 1 },
      },
    ]);
  });

  it('es reproducible: mismos datos y misma fecha, mismo resultado', async () => {
    const a = preparar({
      reportes: [reporte('2026-12-01', 0)],
      dias: ['2026-12-01'],
    });
    const b = preparar({
      reportes: [reporte('2026-12-01', 0)],
      dias: ['2026-12-01'],
    });
    const ahora = new Date('2026-12-05T12:00:00-05:00');
    await a.caso.calcular('u1', ['RACHA'], ahora);
    await b.caso.calcular('u1', ['RACHA'], ahora);
    expect(a.guardados[0]).toEqual(b.guardados[0]);
  });
});
