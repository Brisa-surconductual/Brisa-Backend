import { CalcularAdherenciaUseCase } from './calcular-adherencia.use-case';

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
