import type { CalculoConsumo } from '../ports/consumo.repository';
import { CalcularConsumoUseCase } from './calcular-consumo.use-case';

const co = (dia: string, hora = '00:00') =>
  new Date(`2026-12-${dia}T${hora}:00-05:00`);

const unidad = (
  id: string,
  inicio: string,
  fin: string,
  inicio_instante: Date,
  fin_instante: Date,
) => ({
  id_unidad_temporal: id,
  nombre_unidad: id,
  orden_unidad: 1,
  inicio,
  fin,
  inicio_instante,
  fin_instante,
});

/** Dos unidades que cambian el 21 de diciembre a la hora indicada. */
const cambioEl21 = (hora: string) => [
  unidad('u1', '2026-12-14', '2026-12-20', co('14', hora), co('21', hora)),
  unidad('u2', '2026-12-21', '2026-12-27', co('21', hora), co('28', hora)),
];

async function calcular(
  unidades: ReturnType<typeof unidad>[],
  ahora: Date,
): Promise<{ calculo: CalculoConsumo; proximoCierre: Date | null }> {
  const guardar = jest.fn().mockResolvedValue([]);
  const caso = new CalcularConsumoUseCase(
    { obtenerReportes: () => Promise.resolve([]), guardar } as never,
    { listar: () => Promise.resolve(unidades) } as never,
    { obtenerFrecuencia: () => Promise.resolve(3) },
    {
      obtenerSnapshot: () =>
        Promise.resolve({
          RANGO_FRECUENCIA_DIARIA: 50,
          UMBRAL_TENDENCIA: 10,
        }),
    } as never,
  );
  const r = await caso.calcular('u', ['TENDENCIA_CONSUMO'], ahora);
  const [, , calculo] = guardar.mock.calls[0] as [string, Date, CalculoConsumo];
  return { calculo, proximoCierre: r.proximoCierre ?? null };
}

const tipo = (c: CalculoConsumo, id: string) =>
  c.tendencias.find((t) => t.id_unidad_temporal === id)?.tipo_valor;

describe('CalcularConsumoUseCase: fin efectivo de la unidad (RF-58 / RF-75)', () => {
  it.each(['00:20', '18:57'])(
    'unidad que termina a las %s: sigue provisional a las 00:00 y se agenda su fin',
    async (hora) => {
      const unidades = cambioEl21(hora);
      const antes = await calcular(unidades, co('21'));
      expect(tipo(antes.calculo, 'u1')).toBe('PROVISIONAL');
      expect(antes.proximoCierre).toEqual(co('21', hora));

      const alFin = await calcular(unidades, co('21', hora));
      expect(tipo(alFin.calculo, 'u1')).toBe('DEFINITIVO');
      expect(alFin.proximoCierre).toEqual(co('28', hora));
    },
  );

  it('la última unidad queda definitiva a su hora, sin esperar al día siguiente', async () => {
    const ultima = [
      unidad(
        'u1',
        '2026-12-14',
        '2026-12-21',
        co('14', '18:57'),
        co('21', '18:57'),
      ),
    ];
    const antes = await calcular(ultima, co('21', '10:00'));
    expect(antes.proximoCierre).toEqual(co('21', '18:57'));
    const alFin = await calcular(ultima, co('21', '18:57'));
    expect(tipo(alFin.calculo, 'u1')).toBe('DEFINITIVO');
    expect(alFin.proximoCierre).toBeNull();
  });

  it('una pausa parcial que desplaza el fin aplaza el definitivo', async () => {
    const pausada = [
      unidad('u1', '2026-12-14', '2026-12-22', co('14'), co('23', '10:30')),
    ];
    const antes = await calcular(pausada, co('23', '10:00'));
    expect(tipo(antes.calculo, 'u1')).toBe('PROVISIONAL');
    expect(antes.proximoCierre).toEqual(co('23', '10:30'));
  });

  it('en cohorte (fin a medianoche) se comporta igual que antes', async () => {
    const unidades = cambioEl21('00:00');
    const antes = await calcular(unidades, co('20', '23:59'));
    expect(tipo(antes.calculo, 'u1')).toBe('PROVISIONAL');
    expect(antes.proximoCierre).toEqual(co('21'));
    const alFin = await calcular(unidades, co('21'));
    expect(tipo(alFin.calculo, 'u1')).toBe('DEFINITIVO');
    expect(alFin.proximoCierre).toEqual(co('28'));
  });
});

describe('CalcularConsumoUseCase: inicio efectivo de la unidad (RF-58)', () => {
  it('la unidad siguiente no existe hasta la hora en que termina la anterior', async () => {
    const { calculo } = await calcular(cambioEl21('18:57'), co('21', '10:00'));
    expect(calculo.tendencias.map((t) => t.id_unidad_temporal)).toEqual(['u1']);
    expect(calculo.frecuencias.map((f) => f.id_unidad_temporal)).toEqual([
      'u1',
    ]);
  });
});
