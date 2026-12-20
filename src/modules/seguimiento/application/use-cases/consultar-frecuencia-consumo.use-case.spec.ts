import { ConsultarFrecuenciaConsumoUseCase } from './consultar-frecuencia-consumo.use-case';

const corte = new Date('2026-12-21T18:57:00-05:00');
const unidades = [
  {
    id_unidad_temporal: 'u1',
    nombre_unidad: 'Semana 1',
    orden_unidad: 1,
    inicio: '2026-12-14',
    fin: '2026-12-20',
    inicio_instante: new Date('2026-12-14T18:57:00-05:00'),
    fin_instante: corte,
  },
  {
    id_unidad_temporal: 'u2',
    nombre_unidad: 'Semana 2',
    orden_unidad: 2,
    inicio: '2026-12-21',
    fin: '2026-12-27',
    inicio_instante: corte,
    fin_instante: new Date('2026-12-28T18:57:00-05:00'),
  },
];

describe('ConsultarFrecuenciaConsumoUseCase: fin efectivo de la unidad', () => {
  const leer = jest.fn().mockResolvedValue({
    diarias: [],
    frecuencias: [],
    tendencia: null,
    total_dias_reportados: 0,
    excluidos: 0,
    estado_indicador: 'ACTUALIZADO',
    fecha_ultimo_calculo: null,
  });
  const caso = new ConsultarFrecuenciaConsumoUseCase(
    { listar: () => Promise.resolve(unidades) } as never,
    { leer } as never,
  );

  it('antes de la hora de fin muestra la unidad que aún corre, hasta hoy', async () => {
    const r = await caso.execute(
      'u',
      undefined,
      new Date('2026-12-21T10:00:00-05:00'),
    );
    expect(r.frecuencia_unidad?.id_unidad_temporal).toBe('u1');
    expect(leer).toHaveBeenLastCalledWith(
      'u',
      'u1',
      '2026-12-08',
      '2026-12-21',
    );
  });

  it('desde la hora de fin muestra la unidad nueva', async () => {
    const r = await caso.execute('u', undefined, corte);
    expect(r.frecuencia_unidad?.id_unidad_temporal).toBe('u2');
  });
});
