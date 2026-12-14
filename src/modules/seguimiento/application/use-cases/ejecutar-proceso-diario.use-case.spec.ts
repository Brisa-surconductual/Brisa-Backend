import { Logger } from '@nestjs/common';
import type {
  EstudianteProgramado,
  ProcesoProgramadoRepository,
  ResumenProceso,
} from '../ports/proceso-programado.repository';
import type { VistaCohortePort } from '../ports/vista-cohorte.port';
import type { BarridoSesionesChatUseCase } from './barrido-sesiones-chat.use-case';
import type { ConsolidarEntradasDiarioUseCase } from './consolidar-entradas-diario.use-case';
import { EjecutarProcesoDiarioUseCase } from './ejecutar-proceso-diario.use-case';
import type { ProcesarRecalculoUseCase } from './procesar-recalculo.use-case';

// 00:15 del 15 de diciembre en Colombia.
const AHORA = new Date('2026-12-15T05:15:00.000Z');

function preparar(
  opciones: {
    estudiantes?: EstudianteProgramado[];
    pendientes?: string[];
    fallan?: string[];
    enCurso?: boolean;
    fallaBarrido?: boolean;
    fallaListado?: boolean;
    calculoFallido?: string[];
    /** Consultas en las que el trabajo sigue en manos de otro consumidor. */
    consultasPendientes?: number;
  } = {},
) {
  const eventos: string[] = [];
  const registrados: [string, string | null][] = [];
  const finalizados: [string, ResumenProceso][] = [];
  const estudiantes = opciones.estudiantes ?? [
    { idUsuario: 'u1', yaProcesado: false },
    { idUsuario: 'u2', yaProcesado: false },
    { idUsuario: 'u3', yaProcesado: false },
  ];
  let cola = 0;
  let ocupadas = opciones.consultasPendientes ?? 0;
  const repositorio = {
    liberarColgadas: () => Promise.resolve(0),
    iniciar: (fecha: string) => {
      eventos.push(`iniciar:${fecha}`);
      return Promise.resolve(opciones.enCurso ? null : 'e1');
    },
    listarEstudiantes: (_f: string, cursor: string | null, limite: number) => {
      if (opciones.fallaListado) return Promise.reject(new Error('sin base'));
      const desde = estudiantes.findIndex((e) => e.idUsuario === cursor) + 1;
      return Promise.resolve(estudiantes.slice(desde, desde + limite));
    },
    tieneCierresPendientes: (id: string) =>
      Promise.resolve((opciones.pendientes ?? []).includes(id)),
    encolar: (id: string, conCierre: boolean) => {
      if ((opciones.fallan ?? []).includes(id))
        return Promise.reject(new TypeError('dato roto'));
      cola++;
      eventos.push(`encolar:${id}${conCierre ? ':cierre' : ''}`);
      return Promise.resolve();
    },
    registrarUsuario: (
      _e: string,
      id: string,
      _f: string,
      error: string | null,
    ) => {
      registrados.push([id, error]);
      return Promise.resolve();
    },
    estadoRecalculo: (ids: string[]) => {
      if (ocupadas-- > 0) {
        eventos.push('espera');
        return Promise.resolve({ pendientes: ids, fallidos: [] });
      }
      return Promise.resolve({
        pendientes: [],
        fallidos: ids.filter((id) =>
          (opciones.calculoFallido ?? []).includes(id),
        ),
      });
    },
    contarCierres: (idEjecucion: string) =>
      Promise.resolve(idEjecucion === 'e1' ? 2 : 0),
    finalizar: (_e: string, estado: string, resumen: ResumenProceso) => {
      eventos.push('finalizar');
      finalizados.push([estado, resumen]);
      return Promise.resolve();
    },
  } as unknown as ProcesoProgramadoRepository;

  const proceso = new EjecutarProcesoDiarioUseCase(
    repositorio,
    {
      execute: () => {
        eventos.push('barrido');
        return opciones.fallaBarrido
          ? Promise.reject(new Error('chat caído'))
          : Promise.resolve({ abandonadas: 4, reintentadas: 1 });
      },
    } as unknown as BarridoSesionesChatUseCase,
    {
      execute: () =>
        Promise.resolve([
          { resultado: 'EXITOSA' },
          { resultado: 'EXITOSA' },
          { resultado: 'FALLIDA' },
        ]),
    } as unknown as ConsolidarEntradasDiarioUseCase,
    {
      procesarSiguiente: () => {
        if (cola === 0) return Promise.resolve(false);
        cola--;
        eventos.push('calcular');
        return Promise.resolve(true);
      },
    } as unknown as ProcesarRecalculoUseCase,
    {
      actualizarProgramada: () => {
        eventos.push('cohorte');
        return Promise.resolve(1);
      },
    } as unknown as VistaCohortePort,
  );
  return { proceso, eventos, registrados, finalizados };
}

describe('EjecutarProcesoDiarioUseCase (RF-75)', () => {
  const variables = { ...process.env };
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });
  afterEach(() => {
    process.env = { ...variables };
    jest.restoreAllMocks();
  });

  it('barre, calcula y deja la cohorte para el final, con la fecha de Colombia', async () => {
    const p = preparar({
      estudiantes: [{ idUsuario: 'u1', yaProcesado: false }],
      pendientes: ['u1'],
    });
    await p.proceso.execute(AHORA);

    expect(p.eventos).toEqual([
      'iniciar:2026-12-15',
      'barrido',
      'encolar:u1:cierre',
      'calcular',
      'cohorte',
      'finalizar',
    ]);
    expect(p.finalizados).toEqual([
      [
        'COMPLETADA',
        expect.objectContaining({
          fechaEjecucion: '2026-12-15',
          usuariosProcesados: 1,
          sesionesAbandonadas: 4,
          eventosReintentados: 3,
          unidadesCerradas: 2,
          pasosFallidos: [],
        }),
      ],
    ]);
  });

  it('el fallo de un estudiante no detiene a los demás', async () => {
    const p = preparar({ fallan: ['u2'] });
    await p.proceso.execute(AHORA);

    expect(p.registrados).toEqual([
      ['u1', null],
      ['u2', 'TypeError'],
      ['u3', null],
    ]);
    expect(p.finalizados[0][1]).toMatchObject({
      usuariosProcesados: 2,
      usuariosFallidos: 1,
    });
  });

  it('omite a quien ya se procesó en la fecha y recorre todos los lotes', async () => {
    process.env.SEGUIMIENTO_PROCESO_LOTE = '2';
    const p = preparar({
      estudiantes: [
        { idUsuario: 'u1', yaProcesado: true },
        { idUsuario: 'u2', yaProcesado: false },
        { idUsuario: 'u3', yaProcesado: false },
      ],
    });
    await p.proceso.execute(AHORA);

    expect(p.eventos.filter((e) => e.startsWith('encolar'))).toEqual([
      'encolar:u2',
      'encolar:u3',
    ]);
    expect(p.finalizados[0][1]).toMatchObject({
      usuariosProcesados: 2,
      usuariosOmitidos: 1,
    });
    // La tabla cuenta los omitidos al registrarlos.
    expect(p.registrados.map(([id]) => id)).toEqual(['u1', 'u2', 'u3']);
  });

  it('con otra ejecución en curso no hace nada', async () => {
    const p = preparar({ enCurso: true });
    await p.proceso.execute(AHORA);

    expect(p.eventos).toEqual(['iniciar:2026-12-15']);
  });

  it('un barrido fallido queda anotado y el resto continúa', async () => {
    const p = preparar({ fallaBarrido: true });
    await p.proceso.execute(AHORA);

    expect(p.finalizados[0]).toEqual([
      'COMPLETADA',
      expect.objectContaining({
        usuariosProcesados: 3,
        pasosFallidos: ['BARRIDO_CHAT'],
      }),
    ]);
  });

  it('registra a cada estudiante según el resultado de su cálculo', async () => {
    const p = preparar({ calculoFallido: ['u2'] });
    await p.proceso.execute(AHORA);

    expect(p.registrados).toEqual([
      ['u1', null],
      ['u2', 'RECALCULO_FALLIDO'],
      ['u3', null],
    ]);
    expect(p.finalizados[0][1]).toMatchObject({
      usuariosProcesados: 2,
      usuariosFallidos: 1,
    });
  });

  it('espera los cálculos de otro consumidor antes de publicar la cohorte', async () => {
    const p = preparar({
      estudiantes: [{ idUsuario: 'u1', yaProcesado: false }],
      consultasPendientes: 1,
    });
    await p.proceso.execute(AHORA);

    expect(p.eventos.indexOf('espera')).toBeGreaterThan(-1);
    expect(p.eventos.indexOf('espera')).toBeLessThan(
      p.eventos.indexOf('cohorte'),
    );
    expect(p.registrados).toEqual([['u1', null]]);
  });

  it('un fallo al listar estudiantes no impide publicar la cohorte', async () => {
    const p = preparar({ fallaListado: true });
    await p.proceso.execute(AHORA);

    expect(p.eventos).toContain('cohorte');
  });

  it('si no puede listar estudiantes cierra la ejecución como FALLIDA', async () => {
    const p = preparar({ fallaListado: true });
    await p.proceso.execute(AHORA);

    expect(p.finalizados[0][0]).toBe('FALLIDA');
  });
});
