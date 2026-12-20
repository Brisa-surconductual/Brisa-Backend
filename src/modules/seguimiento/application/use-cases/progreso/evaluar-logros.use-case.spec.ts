import type {
  FuentesLogros,
  ProgresoRepository,
} from '../../ports/progreso.repository';
import { EvaluarLogrosUseCase } from './evaluar-logros.use-case';

const PARAMETROS = {
  CLASIFICACION_PROGRESO: [
    { nivel: 'INICIAL', min: 0, max: 25 },
    { nivel: 'EN_AVANCE', min: 25, max: 50 },
    { nivel: 'AVANZADO', min: 50, max: 75 },
    { nivel: 'CONSOLIDADO', min: 75, max: 100 },
  ],
};
const fuentes: FuentesLogros = {
  racha_activa: 8,
  frecuencia_unidad: 1,
  adherencia_sesiones: 95,
  dias_con_entrada: 4,
  episodios_unidad: 0,
  episodios_anterior: 3,
};

function preparar(
  fechas: {
    id_unidad_temporal: string;
    inicio: string;
    fin: string;
    fin_instante?: Date;
    inicio_instante?: Date;
  }[],
) {
  // Sin hora propia, la unidad empieza y termina a la medianoche de Colombia.
  const unidades = fechas.map((u) => ({
    inicio_instante: new Date(`${u.inicio}T00:00:00-05:00`),
    fin_instante: new Date(Date.parse(`${u.fin}T00:00:00-05:00`) + 86_400_000),
    ...u,
  }));
  const registrar = jest.fn((_u, _un, lista: { codigo_logro: string }[]) =>
    Promise.resolve(lista.map((l) => l.codigo_logro)),
  );
  const repo = {
    fuentesLogros: jest.fn().mockResolvedValue(fuentes),
    registrarLogros: registrar,
  } as unknown as ProgresoRepository;
  const caso = new EvaluarLogrosUseCase(
    repo,
    { obtenerSnapshot: () => Promise.resolve(PARAMETROS as never) },
    { obtenerFrecuencia: () => Promise.resolve(3) },
    { listar: () => Promise.resolve(unidades) } as never,
  );
  return { caso, repo, registrar };
}

describe('EvaluarLogrosUseCase como calculador del motor (RF-72, momento EVENTO)', () => {
  const ahora = new Date('2026-12-10T15:00:00Z'); // 10 de diciembre en Colombia

  it('declara LOGROS y por evento solo evalúa LOG-01 y LOG-04', async () => {
    const { caso, registrar } = preparar([
      { id_unidad_temporal: 'u2', inicio: '2026-12-08', fin: '2026-12-14' },
    ]);
    expect(caso.indicadores).toEqual(['LOGROS']);
    const r = await caso.calcular('usuario', ['LOGROS'], ahora);
    expect(registrar).toHaveBeenCalledTimes(1);
    expect(registrar.mock.calls[0][1]).toBe('u2');
    expect(
      registrar.mock.calls[0][2].map(
        (l: { codigo_logro: string }) => l.codigo_logro,
      ),
    ).toEqual(['LOG-01', 'LOG-04']);
    expect(r.indicadores).toEqual([
      expect.objectContaining({
        indicador: 'LOGROS',
        estado: 'ACTUALIZADO',
        evidencia: { momento: 'EVENTO', logros_nuevos: ['LOG-01', 'LOG-04'] },
      }),
    ]);
  });

  it('sin unidad vigente hoy igual evalúa la racha, sin atribuirla a una unidad', async () => {
    const { caso, registrar } = preparar([
      { id_unidad_temporal: 'u1', inicio: '2026-12-01', fin: '2026-12-07' },
    ]);
    await caso.calcular('usuario', ['LOGROS'], ahora);
    expect(registrar.mock.calls[0][1]).toBeNull();
  });

  it('antes de la hora de fin, el logro se atribuye a la unidad que termina', async () => {
    const corte = new Date('2026-12-10T18:57:00-05:00');
    const { caso, registrar } = preparar([
      {
        id_unidad_temporal: 'u1',
        inicio: '2026-12-03',
        fin: '2026-12-09',
        fin_instante: corte,
      },
      {
        id_unidad_temporal: 'u2',
        inicio: '2026-12-10',
        fin: '2026-12-16',
        inicio_instante: corte,
      },
    ]);
    await caso.calcular('usuario', ['LOGROS'], ahora); // 10:00 en Colombia
    expect(registrar.mock.calls[0][1]).toBe('u1');
  });

  it('el día se toma en horario de Colombia, no en UTC', async () => {
    const { caso, registrar } = preparar([
      { id_unidad_temporal: 'u1', inicio: '2026-12-01', fin: '2026-12-09' },
      { id_unidad_temporal: 'u2', inicio: '2026-12-10', fin: '2026-12-14' },
    ]);
    // 03:00 UTC del 10 = 22:00 del 9 en Colombia: todavía es la unidad 1.
    await caso.calcular(
      'usuario',
      ['LOGROS'],
      new Date('2026-12-10T03:00:00Z'),
    );
    expect(registrar.mock.calls[0][1]).toBe('u1');
  });
});
