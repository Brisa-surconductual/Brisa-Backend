import { CalcularAdherenciaUseCase } from './calcular-adherencia.use-case';
import type { CalculoAdherencia } from '../ports/adherencia.repository';

describe('CalcularAdherenciaUseCase como calculadora de RF-56', () => {
  it('sin unidades de cronograma termina como calculado y sin cierre pendiente', async () => {
    const repositorio = {
      obtenerSesiones: jest.fn().mockResolvedValue([]),
      guardar: jest.fn().mockResolvedValue([]),
    };
    const calculador = new CalcularAdherenciaUseCase(
      repositorio as never,
      {
        obtener: () => Promise.resolve({ unidades: [], cierresChat: [] }),
      },
      {} as never,
      {} as never,
      {} as never,
      {
        obtenerSnapshot: () =>
          Promise.resolve({ PESOS_ADHERENCIA: { chat: 1 } }),
      } as never,
    );

    const resultado = await calculador.calcular(
      'u1',
      ['USO_DIARIO', 'ADHERENCIA_GLOBAL'],
      new Date(),
    );

    expect(resultado.indicadores.map((r) => [r.indicador, r.estado])).toEqual([
      ['USO_DIARIO', 'ACTUALIZADO'],
      ['ADHERENCIA_GLOBAL', 'ACTUALIZADO'],
    ]);
    expect(resultado.proximoCierre).toBeNull();
    expect(resultado.reintentar).toBe(false);
  });
});

describe('CalcularAdherenciaUseCase: fin efectivo de la unidad (RF-67 / RF-75)', () => {
  const co = (dia: string, hora = '00:00') =>
    new Date(`2026-12-${dia}T${hora}:00-05:00`);
  const unidades = [
    {
      id_unidad_temporal: 'u1',
      inicio: '2026-12-14',
      fin: '2026-12-20',
      inicio_instante: co('14', '18:57'),
      fin_instante: co('21', '18:57'),
      publicada: true,
    },
    {
      id_unidad_temporal: 'u2',
      inicio: '2026-12-21',
      fin: '2026-12-27',
      inicio_instante: co('21', '18:57'),
      fin_instante: co('28', '18:57'),
      publicada: true,
    },
  ];

  async function calcular(
    ahora: Date,
    cierresChat: { id: string; unidad: string | null; inicio: Date }[] = [],
  ) {
    const guardar = jest.fn().mockResolvedValue([]);
    const vacio = {
      obtener: () =>
        Promise.resolve({ valor: null, causa: 'FUENTE_NO_DISPONIBLE' }),
    } as never;
    const caso = new CalcularAdherenciaUseCase(
      {
        obtenerSesiones: () => Promise.resolve([]),
        guardar,
      } as never,
      { obtener: () => Promise.resolve({ unidades, cierresChat }) },
      {
        metricasActividad: () =>
          Promise.resolve({ estado: 'DISPONIBLE', metricas: [] }),
      } as never,
      vacio,
      vacio,
      {
        obtenerSnapshot: () =>
          Promise.resolve({
            PESOS_ADHERENCIA: {
              chat: 0.4,
              diario: 0.3,
              gamificacion: 0.2,
              notificaciones: 0.1,
            },
          }),
      } as never,
    );
    const r = await caso.calcular('u', ['ADHERENCIA_GLOBAL'], ahora);
    const [, , calculo] = guardar.mock.calls[0] as [
      string,
      Date,
      CalculoAdherencia,
    ];
    return { calculo, proximoCierre: r.proximoCierre };
  }

  const u1 = (c: CalculoAdherencia) =>
    c.unidades.find((u) => u.idUnidad === 'u1')!;

  it('antes de la hora de fin no hay definitivo ni sesión programada', async () => {
    const { calculo, proximoCierre } = await calcular(co('21'));
    expect(u1(calculo).tipoValor).toBe('PROVISIONAL');
    expect(u1(calculo).sesiones?.programadas).toBe(0);
    expect(proximoCierre).toEqual(co('21', '18:57'));
  });

  it('a la hora de fin queda definitiva, cuenta la sesión y agenda la siguiente', async () => {
    const { calculo, proximoCierre } = await calcular(co('21', '18:57'));
    expect(u1(calculo).tipoValor).toBe('DEFINITIVO');
    expect(u1(calculo).sesiones?.programadas).toBe(1);
    expect(proximoCierre).toEqual(co('28', '18:57'));
  });

  it('una sesión sin consolidar antes de la hora de fin deja pendiente a la unidad que termina', async () => {
    const { calculo } = await calcular(co('21', '19:00'), [
      { id: 's1', unidad: null, inicio: co('21', '10:00') },
    ]);
    expect(u1(calculo).tipoValor).toBe('PROVISIONAL');
  });
});

describe('CalcularAdherenciaUseCase: inicio efectivo de la unidad (RF-67)', () => {
  it('no crea la fila de la unidad siguiente antes de su hora de inicio', async () => {
    const guardar = jest.fn().mockResolvedValue([]);
    const vacio = {
      obtener: () =>
        Promise.resolve({ valor: null, causa: 'FUENTE_NO_DISPONIBLE' }),
    } as never;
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
      inicio,
      fin,
      inicio_instante,
      fin_instante,
      publicada: true,
    });
    const caso = new CalcularAdherenciaUseCase(
      { obtenerSesiones: () => Promise.resolve([]), guardar } as never,
      {
        obtener: () =>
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
            cierresChat: [],
          }),
      },
      {
        metricasActividad: () =>
          Promise.resolve({ estado: 'DISPONIBLE', metricas: [] }),
      } as never,
      vacio,
      vacio,
      { obtenerSnapshot: () => Promise.resolve({}) } as never,
    );

    await caso.calcular('u', ['ADHERENCIA_GLOBAL'], co('21', '10:00'));

    const [, , calculo] = guardar.mock.calls[0] as [
      string,
      Date,
      CalculoAdherencia,
    ];
    expect(calculo.unidades.map((u) => u.idUnidad)).toEqual(['u1']);
  });
});
