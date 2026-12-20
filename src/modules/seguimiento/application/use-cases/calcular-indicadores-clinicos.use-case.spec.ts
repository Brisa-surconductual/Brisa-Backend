import { Logger } from '@nestjs/common';
import type { CronogramaUbicacionPort } from '../../../cronograma/application/ports/cronograma-ubicacion.port';
import type { Indicador } from '../ports/calculador-indicadores';
import type { ParametrosVigentesPort } from '../ports/parametros-vigentes.port';
import { CalcularIndicadoresClinicosUseCase } from './calcular-indicadores-clinicos.use-case';

const CLINICOS: Indicador[] = [
  'PATRONES_CRAVING',
  'DISTRIBUCION_EMOCIONAL',
  'CRAVING_UNIDAD',
  'ASOCIACION_EMOCION_CRAVING',
];

function preparar() {
  const repositorio = {
    leerDatos: jest.fn().mockResolvedValue({ diario: [], craving: [] }),
    guardarPatrones: jest.fn().mockResolvedValue(undefined),
    guardarDistribuciones: jest.fn().mockResolvedValue(undefined),
    guardarCravingPorUnidad: jest.fn().mockResolvedValue(undefined),
    guardarAsociacion: jest.fn().mockResolvedValue(undefined),
  };
  const calculador = new CalcularIndicadoresClinicosUseCase(
    repositorio,
    {
      unidadesEfectivasUsuario: () => Promise.resolve({ unidades: [] }),
    } as unknown as CronogramaUbicacionPort,
    {
      obtenerSnapshot: () =>
        Promise.resolve({
          MINIMO_ENTRADAS_ANALISIS: 5,
          UMBRAL_TENDENCIA: 10,
        }),
    } as unknown as ParametrosVigentesPort,
  );
  return { calculador, repositorio };
}

describe('CalcularIndicadoresClinicosUseCase como calculadora de RF-56', () => {
  beforeEach(() => jest.spyOn(Logger.prototype, 'warn').mockImplementation());
  afterEach(() => jest.restoreAllMocks());

  it('si falla el guardado de un indicador, los otros tres se actualizan', async () => {
    const p = preparar();
    p.repositorio.guardarDistribuciones.mockRejectedValue(new Error('caída'));

    const { indicadores } = await p.calculador.calcular(
      'u1',
      CLINICOS,
      new Date(),
    );

    expect(indicadores.map((r) => [r.indicador, r.estado])).toEqual([
      ['PATRONES_CRAVING', 'ACTUALIZADO'],
      ['DISTRIBUCION_EMOCIONAL', 'ERROR_CALCULO'],
      ['CRAVING_UNIDAD', 'ACTUALIZADO'],
      ['ASOCIACION_EMOCION_CRAVING', 'ACTUALIZADO'],
    ]);
    expect(p.repositorio.guardarAsociacion).toHaveBeenCalled();
  });

  it('solo calcula y guarda lo que pide la tabla', async () => {
    const p = preparar();

    await p.calculador.calcular('u1', ['CRAVING_UNIDAD'], new Date());

    expect(p.repositorio.guardarCravingPorUnidad).toHaveBeenCalled();
    expect(p.repositorio.guardarPatrones).not.toHaveBeenCalled();
    expect(p.repositorio.guardarAsociacion).not.toHaveBeenCalled();
  });
});

describe('CalcularIndicadoresClinicosUseCase: unidad por hora (RF-62)', () => {
  it('el craving anterior a la hora de fin es de la unidad que termina', async () => {
    const co = (dia: string, hora: string) =>
      new Date(`2026-12-${dia}T${hora}:00-05:00`);
    const unidad = (
      id: string,
      inicio: string,
      fin: string,
      inicio_instante: Date,
      fin_instante: Date,
    ) => ({
      id_unidad_temporal: id,
      fecha_inicio_efectiva: inicio,
      fecha_fin_efectiva: fin,
      inicio_instante,
      fin_instante,
    });
    const registro = (instante: Date, nivel: number) => ({
      fecha: '2026-12-21',
      instante,
      franja: null,
      dia_semana: null,
      nivel,
      fuente: 'DIARIO',
      en_pausa: false,
    });
    const p = preparar();
    p.repositorio.leerDatos.mockResolvedValue({
      diario: [],
      craving: [registro(co('21', '10:00'), 4), registro(co('21', '21:00'), 2)],
    });
    const calculador = new CalcularIndicadoresClinicosUseCase(
      p.repositorio,
      {
        unidadesEfectivasUsuario: () =>
          Promise.resolve({
            unidades: [
              unidad(
                'u1',
                '2026-12-14',
                '2026-12-20',
                co('14', '18:57'),
                co('21', '18:57'),
              ),
              unidad(
                'u2',
                '2026-12-21',
                '2026-12-27',
                co('21', '18:57'),
                co('28', '18:57'),
              ),
            ],
          }),
      } as unknown as CronogramaUbicacionPort,
      {
        obtenerSnapshot: () =>
          Promise.resolve({
            MINIMO_ENTRADAS_ANALISIS: 5,
            UMBRAL_TENDENCIA: 10,
          }),
      } as unknown as ParametrosVigentesPort,
    );

    await calculador.calcular('u', ['CRAVING_UNIDAD'], co('22', '00:00'));

    const [, , filas] = p.repositorio.guardarCravingPorUnidad.mock.calls[0] as [
      string,
      Date,
      { id_unidad_temporal: string; promedio: number | null }[],
    ];
    expect(filas.map((f) => [f.id_unidad_temporal, f.promedio])).toEqual([
      ['u1', 4],
      ['u2', 2],
    ]);
  });
});
