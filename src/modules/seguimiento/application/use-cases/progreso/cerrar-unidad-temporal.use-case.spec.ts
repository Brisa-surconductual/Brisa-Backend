import { CerrarUnidadTemporalUseCase } from './cerrar-unidad-temporal.use-case';
import type {
  CierreAGuardar,
  CierreExistente,
  FuentesLogros,
  FuentesPuntaje,
  PlantillaVigente,
  UnidadPorCerrar,
} from '../../ports/progreso.repository';
import { ProgresoRepository } from '../../ports/progreso.repository';
import { CalcularPuntajeProgresoUseCase } from './calcular-puntaje-progreso.use-case';
import { ClasificarNivelProgresoUseCase } from './clasificar-nivel-progreso.use-case';
import { EvaluarLogrosUseCase } from './evaluar-logros.use-case';
import { GenerarRetroalimentacionUseCase } from './generar-retroalimentacion.use-case';

const AHORA = new Date('2026-12-20T15:00:00Z');
const PARAMETROS = {
  PESOS_PROGRESO: { consumo: 0.4, adherencia: 0.4, emocional: 0.2 },
  PUNTAJE_EMOCIONAL: {
    MOTIVADO: 100,
    NEUTRO: 60,
    IRRITABLE: 40,
    TRISTE: 30,
    ANSIOSO: 20,
  },
  CLASIFICACION_PROGRESO: [
    { nivel: 'INICIAL', min: 0, max: 25 },
    { nivel: 'EN_AVANCE', min: 25, max: 50 },
    { nivel: 'AVANZADO', min: 50, max: 75 },
    { nivel: 'CONSOLIDADO', min: 75, max: 100 },
  ],
};
const unidad = (n: number, cerrada = false): UnidadPorCerrar => ({
  id_unidad_temporal: `u${n}`,
  orden_unidad: n,
  cerrada,
});
const fuentesBuenas: FuentesPuntaje = {
  tendencia: { valor: 'REDUCCION' },
  adherencia: { indice: 90 },
  distribucion: [{ categoria: 'MOTIVADO', n_entradas: 3 }],
  racha_activa: 4,
};
const noDefinitivas: FuentesPuntaje = { ...fuentesBuenas, adherencia: null };
const logrosVacios: FuentesLogros = {
  racha_activa: 4,
  frecuencia_unidad: null,
  adherencia_sesiones: 85,
  dias_con_entrada: 5,
  episodios_unidad: 0,
  episodios_anterior: null,
};
const plantilla: PlantillaVigente = {
  version: 1,
  texto: 'Mensaje',
  provisional: true,
};

interface Opciones {
  pendientes?: UnidadPorCerrar[];
  fuentes?: Record<string, FuentesPuntaje>;
  existentes?: Record<string, CierreExistente>;
  dias?: string[];
  /** Hora de Colombia a la que empiezan y terminan las unidades. */
  hora?: string;
  plantilla?: PlantillaVigente | null;
  falla?: 'logros' | 'cierre';
}

function preparar(o: Opciones = {}) {
  const cierres: CierreAGuardar[] = [];
  const logros: {
    unidad: string | null;
    codigos: string[];
    momento: string;
  }[] = [];
  const retros: { unidad: string; nivel: string }[] = [];
  const repo = {
    unidadesPorCerrar: jest.fn().mockResolvedValue(o.pendientes ?? [unidad(1)]),
    cierreExistente: jest.fn((_: string, id: string) =>
      Promise.resolve(o.existentes?.[id] ?? null),
    ),
    fuentesPuntaje: jest.fn((_: string, id: string) =>
      Promise.resolve(o.fuentes?.[id] ?? fuentesBuenas),
    ),
    fuentesLogros: jest.fn().mockResolvedValue(logrosVacios),
    registrarCierre: jest.fn((datos: CierreAGuardar) => {
      if (o.falla === 'cierre') return Promise.reject(new Error('bd'));
      cierres.push(datos);
      return Promise.resolve(true);
    }),
    registrarLogros: jest.fn(
      (
        _u,
        unidadId: string | null,
        lista: { codigo_logro: string }[],
        traza: { referencia_datos_fuente: { momento: string } },
      ) => {
        if (o.falla === 'logros') return Promise.reject(new Error('bd'));
        logros.push({
          unidad: unidadId,
          codigos: lista.map((l) => l.codigo_logro),
          momento: traza.referencia_datos_fuente.momento,
        });
        return Promise.resolve(lista.map((l) => l.codigo_logro));
      },
    ),
    plantillaVigente: jest
      .fn()
      .mockResolvedValue(o.plantilla === undefined ? plantilla : o.plantilla),
    registrarRetroalimentacion: jest.fn(
      (_u, unidadId: string, nivel: string) => {
        retros.push({ unidad: unidadId, nivel });
        return Promise.resolve(true);
      },
    ),
  } as unknown as ProgresoRepository;
  const parametros = {
    obtenerSnapshot: jest.fn().mockResolvedValue(PARAMETROS),
  };
  const instante = (dia: number) =>
    new Date(
      `2026-12-${String(dia).padStart(2, '0')}T${o.hora ?? '00:00'}:00-05:00`,
    );
  const unidades = {
    listar: jest.fn().mockResolvedValue(
      [1, 2, 3].map((n) => ({
        id_unidad_temporal: `u${n}`,
        nombre_unidad: `Unidad ${n}`,
        orden_unidad: n,
        inicio: `2026-12-${String(n * 7).padStart(2, '0')}`,
        fin: `2026-12-${String(n * 7 + 6).padStart(2, '0')}`,
        inicio_instante: instante(n * 7),
        fin_instante: instante(n * 7 + 7),
      })),
    ),
  };
  // Un día suelto equivale a una interacción a mediodía.
  const interacciones = {
    diasConInteraccion: jest.fn(),
    instantesConInteraccion: jest
      .fn()
      .mockResolvedValue(
        (o.dias ?? ['2026-12-08']).map(
          (d) => new Date(d.includes('T') ? d : `${d}T12:00:00-05:00`),
        ),
      ),
  };
  const lineaBase = { obtenerFrecuencia: jest.fn().mockResolvedValue(3) };
  const caso = new CerrarUnidadTemporalUseCase(
    repo,
    unidades as never,
    interacciones,
    new CalcularPuntajeProgresoUseCase(parametros),
    new ClasificarNivelProgresoUseCase(parametros),
    new EvaluarLogrosUseCase(repo, parametros, lineaBase, unidades as never),
    new GenerarRetroalimentacionUseCase(repo),
  );
  return { caso, repo, cierres, logros, retros };
}

describe('CerrarUnidadTemporalUseCase', () => {
  it('cierra una unidad: puntaje, nivel, logros de cierre y retroalimentación, en ese orden', async () => {
    const { caso, cierres, logros, retros } = preparar();
    const r = await caso.registrarDefinitivos('usuario', AHORA);
    expect(r.cerradas).toBe(1);
    expect(cierres).toHaveLength(1);
    // 100·0.4 + 90·0.4 + 100·0.2 = 96
    expect(cierres[0].puntaje.puntaje).toBe(96);
    expect(cierres[0].nivel.nivel).toBe('CONSOLIDADO');
    expect(cierres[0].sinParticipacion).toBe(false);
    expect(cierres[0].racha).toBe(4);
    expect(logros[0]).toMatchObject({ unidad: 'u1', momento: 'CIERRE' });
    expect(logros[0].codigos).toEqual(['LOG-03', 'LOG-04', 'LOG-05']);
    expect(retros).toEqual([{ unidad: 'u1', nivel: 'CONSOLIDADO' }]);
    expect(r.resultados.map((x) => x.indicador)).toEqual([
      'PUNTAJE_PROGRESO',
      'NIVEL_PROGRESO',
      'LOGROS',
      'RETROALIMENTACION',
    ]);
    expect(r.resultados.every((x) => x.estado === 'ACTUALIZADO')).toBe(true);
  });

  it('unidad sin interacciones: puntaje 0.0 definitivo, nivel INICIAL, marca true y sin logros', async () => {
    const { caso, cierres, logros } = preparar({
      dias: ['2026-12-01'],
      fuentes: {
        u1: {
          ...fuentesBuenas,
          tendencia: { valor: 'NO_CALCULADA' },
          adherencia: { indice: 0 },
          distribucion: [],
        },
      },
    });
    await caso.registrarDefinitivos('usuario', AHORA);
    expect(cierres[0].sinParticipacion).toBe(true);
    expect(cierres[0].puntaje.observacion_calculo).toContain(
      'UNIDAD_SIN_PARTICIPACION',
    );
    expect(cierres[0].nivel.nivel).toBe('INICIAL');
    expect(logros).toEqual([]);
  });

  it('una sola entrada en la unidad ya cuenta como participación', async () => {
    const { caso, cierres } = preparar({ dias: ['2026-12-13'] });
    await caso.registrarDefinitivos('usuario', AHORA);
    expect(cierres[0].sinParticipacion).toBe(false);
  });

  it('lo registrado el día del cambio antes de la hora de fin es de la unidad que termina', async () => {
    // La unidad 1 va del 7 a las 18:57 al 14 a las 18:57.
    const { caso, cierres } = preparar({
      hora: '18:57',
      dias: ['2026-12-14T10:00:00-05:00'],
    });
    await caso.registrarDefinitivos('usuario', AHORA);
    expect(cierres[0].sinParticipacion).toBe(false);
  });

  it.each([
    ['antes de su hora de inicio', '2026-12-07T10:00:00-05:00'],
    ['a su hora de fin o después', '2026-12-14T18:57:00-05:00'],
  ])('lo registrado %s no es de la unidad', async (_caso, registro) => {
    const { caso, cierres } = preparar({ hora: '18:57', dias: [registro] });
    await caso.registrarDefinitivos('usuario', AHORA);
    expect(cierres[0].sinParticipacion).toBe(true);
  });

  it('espera si la tendencia o la adherencia aún no son definitivas y no cierra nada', async () => {
    const { caso, cierres } = preparar({ fuentes: { u1: noDefinitivas } });
    const r = await caso.registrarDefinitivos('usuario', AHORA);
    expect(r).toEqual({ cerradas: 0, resultados: [] });
    expect(cierres).toHaveLength(0);
  });

  it('cierra en orden y se detiene en la primera unidad no definitiva', async () => {
    const { caso, cierres } = preparar({
      pendientes: [unidad(1), unidad(2)],
      fuentes: { u2: noDefinitivas },
    });
    const r = await caso.registrarDefinitivos('usuario', AHORA);
    expect(r.cerradas).toBe(1);
    expect(cierres.map((c) => c.idUnidad)).toEqual(['u1']);
  });

  it('reintento de un cierre existente conserva la marca guardada y no lo vuelve a registrar como nuevo', async () => {
    const { caso, cierres } = preparar({
      pendientes: [unidad(1, true)],
      existentes: {
        u1: {
          sin_participacion: true,
          racha_al_cierre: 2,
          nivel: null,
          puntaje: null,
        },
      },
      dias: ['2026-12-10'], // hoy habría participación, pero la marca es inmutable
    });
    await caso.registrarDefinitivos('usuario', AHORA);
    expect(cierres[0].sinParticipacion).toBe(true);
    expect(cierres[0].racha).toBe(2);
  });

  it('cierre ya completo solo repasa logros y retroalimentación', async () => {
    const { caso, cierres, retros, logros } = preparar({
      pendientes: [unidad(1, true)],
      existentes: {
        u1: {
          sin_participacion: false,
          racha_al_cierre: 4,
          nivel: 'AVANZADO',
          puntaje: 80,
        },
      },
    });
    const r = await caso.registrarDefinitivos('usuario', AHORA);
    expect(cierres).toHaveLength(0);
    expect(retros).toEqual([{ unidad: 'u1', nivel: 'AVANZADO' }]);
    expect(r.cerradas).toBe(0);
    // El puntaje guardado se reutiliza: LOG-05 no se pierde en el reintento.
    expect(logros[0].codigos).toContain('LOG-05');
  });

  it('un fallo en logros queda como ERROR_CALCULO, no escribe retroalimentación y no tumba al resto', async () => {
    const { caso, retros } = preparar({
      falla: 'logros',
      pendientes: [unidad(1), unidad(2)],
    });
    const r = await caso.registrarDefinitivos('usuario', AHORA);
    expect(
      r.resultados.some(
        (x) => x.indicador === 'LOGROS' && x.estado === 'ERROR_CALCULO',
      ),
    ).toBe(true);
    expect(retros).toHaveLength(0);
    // se detiene: la unidad 2 no se procesa para no romper el orden
    expect(r.cerradas).toBe(1);
  });

  it('un fallo al guardar el cierre se reporta y no sigue con la cadena', async () => {
    const { caso, logros } = preparar({ falla: 'cierre' });
    const r = await caso.registrarDefinitivos('usuario', AHORA);
    expect(r.cerradas).toBe(0);
    expect(logros).toHaveLength(0);
    expect(r.resultados).toEqual([
      expect.objectContaining({
        indicador: 'PUNTAJE_PROGRESO',
        estado: 'ERROR_CALCULO',
      }),
    ]);
  });

  it('sin plantilla vigente no escribe mensaje y lo deja como DESACTUALIZADO', async () => {
    const { caso, retros } = preparar({ plantilla: null });
    const r = await caso.registrarDefinitivos('usuario', AHORA);
    expect(retros).toHaveLength(0);
    expect(
      r.resultados.find((x) => x.indicador === 'RETROALIMENTACION')?.estado,
    ).toBe('DESACTUALIZADO');
  });
});
