import type {
  CalculadorIndicadores,
  Indicador,
  ResultadoCalculo,
  ResultadoIndicador,
} from '../ports/calculador-indicadores';
import type {
  ColaRecalculoRepository,
  EjecucionRecalculo,
  EstadoEjecucion,
  EstadoIndicador,
  TrabajoRecalculo,
} from '../ports/cola-recalculo.repository';
import { Logger } from '@nestjs/common';
import { ProcesarRecalculoUseCase } from './procesar-recalculo.use-case';

function preparar(
  opciones: {
    tabla?: Indicador[] | Error;
    intentos?: number;
    fuentes?: TrabajoRecalculo['fuentes'];
    antiguedadMs?: number;
    fallaBitacora?: number;
    resultadosCierre?: ResultadoIndicador[];
  } = {},
) {
  const eventos: string[] = [];
  const bitacora: EjecucionRecalculo[] = [];
  const finalizados: {
    estado: EstadoEjecucion;
    reintentarEnMs: number | null;
  }[] = [];
  const agenda: (Date | null)[] = [];
  const abandonados: string[] = [];
  let fallos = opciones.fallaBitacora ?? 0;
  let pendiente: TrabajoRecalculo | null = {
    idTrabajo: 't1',
    idUsuario: 'u1',
    fuentes: opciones.fuentes ?? ['NUEVA_SESION_CHAT'],
    idsRegistroOrigen: ['r1'],
    intentos: opciones.intentos ?? 1,
    fechaCreacion: new Date(Date.now() - (opciones.antiguedadMs ?? 0)),
  };
  const tabla = opciones.tabla ?? [
    'FRECUENCIA_CONSUMO',
    'RACHA',
    'ADHERENCIA_GLOBAL',
  ];
  const cola = {
    reclamar: () => {
      const trabajo = pendiente;
      pendiente = null;
      return Promise.resolve(trabajo);
    },
    indicadoresPara: () =>
      tabla instanceof Error ? Promise.reject(tabla) : Promise.resolve(tabla),
    marcar: (_u: string, ids: Indicador[], estado: EstadoIndicador) => {
      eventos.push(`${estado}:${ids.join(',')}`);
      return Promise.resolve();
    },
    finalizar: (
      _t: string,
      estado: EstadoEjecucion,
      _e: string | null,
      reintentarEnMs: number | null,
    ) => {
      finalizados.push({ estado, reintentarEnMs });
      return Promise.resolve();
    },
    registrar: (ejecucion: EjecucionRecalculo) => {
      if (fallos-- > 0) return Promise.reject(new Error('sin conexión'));
      eventos.push('bitacora');
      bitacora.push(ejecucion);
      return Promise.resolve();
    },
    agendarCierre: (_u: string, fecha: Date | null) => {
      agenda.push(fecha);
      return Promise.resolve();
    },
    recuperarColgados: () => Promise.resolve(0),
    marcarAbandonados: (idUsuario: string) => {
      abandonados.push(idUsuario);
      return Promise.resolve();
    },
    encolarCierresVencidos: () => Promise.resolve(0),
  } as unknown as ColaRecalculoRepository;

  const calculador = (
    indicadores: Indicador[],
    calcular: (solicitados: Indicador[]) => Promise<ResultadoCalculo> = (
      solicitados,
    ) =>
      Promise.resolve({
        indicadores: solicitados.map((indicador) => ({
          indicador,
          estado: 'ACTUALIZADO' as const,
        })),
      }),
  ): CalculadorIndicadores => ({
    indicadores,
    calcular: (_usuario, solicitados) => {
      eventos.push(`calcular:${solicitados.join(',')}`);
      return calcular(solicitados);
    },
  });

  const cerradas: string[] = [];
  const instantesCierre: Date[] = [];
  const cierres = {
    registrarDefinitivos: (idUsuario: string, ahora: Date) => {
      instantesCierre.push(ahora);
      eventos.push('cierre');
      cerradas.push(idUsuario);
      return Promise.resolve({
        cerradas: 1,
        resultados: opciones.resultadosCierre ?? [],
      });
    },
  };

  const motor = (...calculadores: CalculadorIndicadores[]) =>
    new ProcesarRecalculoUseCase(cola, calculadores, cierres);

  return {
    motor,
    calculador,
    eventos,
    bitacora,
    finalizados,
    agenda,
    abandonados,
    cerradas,
    instantesCierre,
  };
}

describe('ProcesarRecalculoUseCase (RF-56)', () => {
  const variables = { ...process.env };
  afterEach(() => {
    process.env = { ...variables };
  });

  it.each(['CIERRE_UNIDAD', 'RECALCULO_PROGRAMADO'] as const)(
    'RF-75: tras un %s sin fallos registra los cierres, después de calcular',
    async (fuente) => {
      const p = preparar({
        fuentes: [fuente],
        tabla: ['ADHERENCIA_GLOBAL'],
      });
      await p.motor(p.calculador(['ADHERENCIA_GLOBAL'])).procesarSiguiente();

      expect(p.cerradas).toEqual(['u1']);
      expect(p.eventos.indexOf('cierre')).toBeGreaterThan(
        p.eventos.indexOf('ACTUALIZADO:ADHERENCIA_GLOBAL'),
      );
    },
  );

  it('RF-75: los cálculos y el cierre usan el mismo instante', async () => {
    const p = preparar({
      fuentes: ['CIERRE_UNIDAD'],
      tabla: ['FRECUENCIA_CONSUMO', 'ADHERENCIA_GLOBAL'],
    });
    const instantes: Date[] = [];
    const tomaTiempo = (indicador: Indicador): CalculadorIndicadores => ({
      indicadores: [indicador],
      calcular: async (_usuario, _solicitados, ahora) => {
        instantes.push(ahora);
        await new Promise((listo) => setTimeout(listo, 5));
        return { indicadores: [{ indicador, estado: 'ACTUALIZADO' }] };
      },
    });
    await p
      .motor(tomaTiempo('FRECUENCIA_CONSUMO'), tomaTiempo('ADHERENCIA_GLOBAL'))
      .procesarSiguiente();

    expect([...instantes, ...p.instantesCierre]).toEqual([
      instantes[0],
      instantes[0],
      instantes[0],
    ]);
  });

  it('RF-75: un cálculo fallido no cierra la unidad', async () => {
    const p = preparar({
      fuentes: ['CIERRE_UNIDAD'],
      tabla: ['ADHERENCIA_GLOBAL'],
    });
    await p
      .motor(
        p.calculador(['ADHERENCIA_GLOBAL'], () =>
          Promise.reject(new Error('falla')),
        ),
      )
      .procesarSiguiente();

    expect(p.cerradas).toEqual([]);
  });

  it('RF-75: el fallo de un indicador ajeno al cierre no lo impide', async () => {
    const p = preparar({
      fuentes: ['CIERRE_UNIDAD'],
      tabla: ['ADHERENCIA_GLOBAL', 'VISTA_COHORTE'],
    });
    await p
      .motor(
        p.calculador(['ADHERENCIA_GLOBAL']),
        p.calculador(['VISTA_COHORTE'], () =>
          Promise.reject(new Error('falla')),
        ),
      )
      .procesarSiguiente();

    expect(p.cerradas).toEqual(['u1']);
  });

  it('RF-82: anexa a la bitácora la evidencia del cierre y marca sus indicadores', async () => {
    const p = preparar({
      fuentes: ['CIERRE_UNIDAD'],
      tabla: ['ADHERENCIA_GLOBAL'],
      resultadosCierre: [
        {
          indicador: 'PUNTAJE_PROGRESO',
          estado: 'ACTUALIZADO',
          version: 'RF-69_v2.1',
          evidencia: { id_unidad_temporal: 'un1', sin_participacion: true },
        },
      ],
    });
    await p.motor(p.calculador(['ADHERENCIA_GLOBAL'])).procesarSiguiente();

    expect(p.eventos).toContain('ACTUALIZADO:PUNTAJE_PROGRESO');
    expect(p.bitacora[0].indicadores).toContainEqual(
      expect.objectContaining({
        indicador: 'PUNTAJE_PROGRESO',
        id_unidad_temporal: 'un1',
        sin_participacion: true,
      }),
    );
    expect(p.bitacora[0].estado).toBe('EXITOSO');
  });

  it('RF-75: si falla una etapa del cierre la ejecución queda PARCIAL, con reintento y la agenda intacta', async () => {
    const p = preparar({
      fuentes: ['CIERRE_UNIDAD'],
      tabla: ['ADHERENCIA_GLOBAL'],
      resultadosCierre: [
        {
          indicador: 'LOGROS',
          estado: 'ERROR_CALCULO',
          error: 'FALLO_CALCULO',
        },
      ],
    });
    await p
      .motor({
        indicadores: ['ADHERENCIA_GLOBAL'],
        calcular: () =>
          Promise.resolve({
            indicadores: [
              { indicador: 'ADHERENCIA_GLOBAL', estado: 'ACTUALIZADO' },
            ],
            proximoCierre: new Date('2026-12-30T00:00:00Z'),
          }),
      })
      .procesarSiguiente();

    expect(p.bitacora[0]).toMatchObject({
      estado: 'PARCIAL',
      error: 'FALLO_CALCULO',
    });
    expect(p.finalizados[0].reintentarEnMs).not.toBeNull();
    expect(p.agenda).toEqual([]);
  });

  it('RF-75: un evento de chat no registra cierres', async () => {
    const p = preparar();
    await p.motor().procesarSiguiente();

    expect(p.cerradas).toEqual([]);
  });

  it('sin trabajo disponible no hace nada', async () => {
    const p = preparar();
    const motor = p.motor();
    await motor.procesarSiguiente();
    await expect(motor.procesarSiguiente()).resolves.toBe(false);
  });

  it('respeta el orden de la tabla, omite lo que no tiene cálculo y registra al final', async () => {
    const p = preparar();
    await p
      .motor(
        p.calculador(['ADHERENCIA_GLOBAL']),
        p.calculador(['FRECUENCIA_CONSUMO']),
      )
      .procesarSiguiente();

    expect(p.eventos).toEqual([
      'CALCULANDO:FRECUENCIA_CONSUMO,ADHERENCIA_GLOBAL',
      'calcular:FRECUENCIA_CONSUMO',
      'ACTUALIZADO:FRECUENCIA_CONSUMO',
      'calcular:ADHERENCIA_GLOBAL',
      'ACTUALIZADO:ADHERENCIA_GLOBAL',
      'bitacora',
    ]);
    expect(p.bitacora).toEqual([
      expect.objectContaining({
        estado: 'EXITOSO',
        fuente: 'NUEVA_SESION_CHAT',
        idEventoOrigen: 'r1',
        error: null,
      }),
    ]);
    expect(p.finalizados).toEqual([
      { estado: 'EXITOSO', reintentarEnMs: null },
    ]);
  });

  it('si un cálculo falla, los demás siguen y la ejecución queda PARCIAL con reintento', async () => {
    const p = preparar();
    await p
      .motor(
        p.calculador(['FRECUENCIA_CONSUMO'], () =>
          Promise.reject(new Error('detalle sensible')),
        ),
        p.calculador(['ADHERENCIA_GLOBAL']),
      )
      .procesarSiguiente();

    expect(p.eventos).toContain('ERROR_CALCULO:FRECUENCIA_CONSUMO');
    expect(p.eventos).toContain('ACTUALIZADO:ADHERENCIA_GLOBAL');
    expect(p.bitacora[0]).toMatchObject({
      estado: 'PARCIAL',
      error: 'FALLO_CALCULO',
      revisionTecnica: true,
    });
    expect(p.finalizados).toEqual([
      { estado: 'PARCIAL', reintentarEnMs: 2_000 },
    ]);
  });

  it('un cálculo que supera el tiempo límite queda en error', async () => {
    process.env.SEGUIMIENTO_RECALCULO_TIMEOUT_MS = '20';
    const p = preparar({ tabla: ['FRECUENCIA_CONSUMO'] });
    await p
      .motor(
        p.calculador(
          ['FRECUENCIA_CONSUMO'],
          () => new Promise<ResultadoCalculo>(() => undefined),
        ),
      )
      .procesarSiguiente();

    expect(p.bitacora[0]).toMatchObject({
      estado: 'FALLIDO',
      error: 'TIEMPO_EXCEDIDO',
    });
  });

  it('si falta la fuente queda DESACTUALIZADO y se programa un reintento', async () => {
    const p = preparar({ tabla: ['USO_DIARIO'] });
    await p
      .motor(
        p.calculador(['USO_DIARIO'], () =>
          Promise.resolve({
            indicadores: [
              { indicador: 'USO_DIARIO', estado: 'DESACTUALIZADO' },
            ],
            reintentar: true,
          }),
        ),
      )
      .procesarSiguiente();

    expect(p.eventos).toContain('DESACTUALIZADO:USO_DIARIO');
    expect(p.bitacora[0].estado).toBe('EXITOSO');
    expect(p.finalizados).toEqual([
      { estado: 'PARCIAL', reintentarEnMs: 2_000 },
    ]);
  });

  it('un indicador que el cálculo no informa no se queda en CALCULANDO', async () => {
    const p = preparar({ tabla: ['USO_DIARIO'] });
    await p
      .motor(
        p.calculador(['USO_DIARIO'], () =>
          Promise.resolve({ indicadores: [] }),
        ),
      )
      .procesarSiguiente();

    expect(p.eventos).toContain('DESACTUALIZADO:USO_DIARIO');
  });

  it.each([
    ['no responde', new Error('sin conexión')],
    ['está vacía', [] as Indicador[]],
  ])(
    'si la tabla de dependencias %s, no toca los valores y registra la incidencia',
    async (_caso, tabla) => {
      const p = preparar({ tabla });
      await p.motor(p.calculador(['FRECUENCIA_CONSUMO'])).procesarSiguiente();

      expect(p.eventos).toEqual(['bitacora']);
      expect(p.bitacora[0]).toMatchObject({
        estado: 'FALLIDO',
        indicadores: [],
        error: 'TABLA_DEPENDENCIAS_NO_DISPONIBLE',
        revisionTecnica: true,
      });
      expect(p.finalizados).toEqual([
        { estado: 'FALLIDO', reintentarEnMs: 2_000 },
      ]);
    },
  );

  it('agotados los 5 reintentos cierra el trabajo y deja el error', async () => {
    const p = preparar({ intentos: 6, tabla: ['FRECUENCIA_CONSUMO'] });
    await p
      .motor(
        p.calculador(['FRECUENCIA_CONSUMO'], () =>
          Promise.reject(new Error('x')),
        ),
      )
      .procesarSiguiente();

    expect(p.eventos).toContain('ERROR_CALCULO:FRECUENCIA_CONSUMO');
    expect(p.finalizados).toEqual([
      { estado: 'FALLIDO', reintentarEnMs: null },
    ]);
  });

  it('agenda el próximo cierre que informa un cálculo', async () => {
    const cierre = new Date('2027-01-01T05:00:00Z');
    const p = preparar({ tabla: ['FRECUENCIA_CONSUMO'] });
    await p
      .motor(
        p.calculador(['FRECUENCIA_CONSUMO'], () =>
          Promise.resolve({ indicadores: [], proximoCierre: cierre }),
        ),
      )
      .procesarSiguiente();

    expect(p.agenda).toEqual([cierre]);
  });

  it('avisa cuando el total desde el evento pasa de 10 s', async () => {
    const aviso = jest.spyOn(Logger.prototype, 'warn');
    await preparar({ antiguedadMs: 11_000, tabla: ['RACHA'] })
      .motor()
      .procesarSiguiente();

    expect(aviso).toHaveBeenCalledWith(
      expect.stringContaining('el recálculo tardó'),
    );
    aviso.mockRestore();
  });

  it('un cierre con un cálculo fallido conserva la agenda para reintentarlo', async () => {
    const p = preparar({
      fuentes: ['CIERRE_UNIDAD'],
      tabla: ['FRECUENCIA_CONSUMO', 'ADHERENCIA_GLOBAL'],
    });
    await p
      .motor(
        p.calculador(['FRECUENCIA_CONSUMO'], () =>
          Promise.reject(new Error('x')),
        ),
        p.calculador(['ADHERENCIA_GLOBAL'], () =>
          Promise.resolve({ indicadores: [], proximoCierre: new Date() }),
        ),
      )
      .procesarSiguiente();

    expect(p.agenda).toEqual([]);
  });

  it('si el motor abandona el trabajo, nada queda CALCULANDO y se registra', async () => {
    const p = preparar({ intentos: 6, fallaBitacora: 1 });
    await p.motor(p.calculador(['RACHA'])).procesarSiguiente();

    expect(p.abandonados).toEqual(['u1']);
    expect(p.bitacora).toEqual([
      expect.objectContaining({ estado: 'FALLIDO', error: 'FALLO_MOTOR' }),
    ]);
  });
});
