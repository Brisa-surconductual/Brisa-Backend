import { randomUUID } from 'node:crypto';
import { Test, type TestingModule } from '@nestjs/testing';
import { Client } from 'pg';
import { PrismaModule } from '../../../../../prisma/prisma.module';
import { ProgresoRepository } from '../../application/ports/progreso.repository';
import { CalcularPuntajeProgresoUseCase } from '../../application/use-cases/progreso/calcular-puntaje-progreso.use-case';
import { CerrarUnidadTemporalUseCase } from '../../application/use-cases/progreso/cerrar-unidad-temporal.use-case';
import { ClasificarNivelProgresoUseCase } from '../../application/use-cases/progreso/clasificar-nivel-progreso.use-case';
import { ConsultarLogrosUseCase } from '../../application/use-cases/progreso/consultar-logros.use-case';
import { ConsultarUltimoCierreUseCase } from '../../application/use-cases/progreso/consultar-ultimo-cierre.use-case';
import { EvaluarLogrosUseCase } from '../../application/use-cases/progreso/evaluar-logros.use-case';
import { GenerarRetroalimentacionUseCase } from '../../application/use-cases/progreso/generar-retroalimentacion.use-case';
import { PrismaProgresoRepository } from './prisma-progreso.repository';

// RF-69, RF-70, RF-72 y RF-74: el cierre contra PostgreSQL, con el rol de la aplicación.
const url = process.env.SEGUIMIENTO_PROGRESO_TEST_DATABASE_URL;
const conPostgres = url ? describe : describe.skip;

jest.setTimeout(60_000);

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
interface ResumenCierre {
  sin_participacion: boolean;
  puntaje: number | null;
  nivel: string | null;
  con_mensaje: boolean;
}

const AHORA = new Date('2026-12-20T15:00:00Z');

conPostgres('Progreso al cierre de la unidad con PostgreSQL', () => {
  let sql: Client;
  let app: TestingModule;
  let consentimiento: string;
  let cronograma: string;
  let unidades: { id: string; inicio: string; fin: string }[];
  let dias: string[] = [];
  let repositorio: ProgresoRepository;
  let cerrar: CerrarUnidadTemporalUseCase;
  let logros: EvaluarLogrosUseCase;
  const variables = ['DATABASE_URL'];
  const original = variables.map((key) => process.env[key]);

  beforeAll(async () => {
    if (!url) throw new Error('Falta la conexión de pruebas.');
    const destino = new URL(url);
    if (
      destino.hostname !== '127.0.0.1' ||
      !/^\/brisa_progreso_rf\d+/u.test(destino.pathname)
    )
      throw new Error('La integración requiere PostgreSQL local de pruebas.');
    sql = new Client({ connectionString: url });
    await sql.connect();
    consentimiento = (
      await sql.query<{ id_consentimiento: string }>(
        `INSERT INTO usuario.consentimientos (version_consentimiento, url_contenido, titulo)
         VALUES ($1, 'https://example.test/rf69', 'Consentimiento de prueba')
         RETURNING id_consentimiento`,
        ['rf69-' + randomUUID().slice(0, 8)],
      )
    ).rows[0].id_consentimiento;
    cronograma = (
      await sql.query<{ id: string }>(
        `INSERT INTO cronograma.cronogramas (nombre_cronograma) VALUES ($1) RETURNING id_cronograma AS id`,
        ['Cronograma ' + randomUUID().slice(0, 8)],
      )
    ).rows[0].id;
    unidades = [];
    for (const [i, [inicio, fin]] of [
      ['2026-12-01', '2026-12-07'],
      ['2026-12-08', '2026-12-14'],
      ['2026-12-15', '2026-12-19'],
    ].entries()) {
      const { rows } = await sql.query<{ id: string }>(
        `INSERT INTO cronograma.unidades_temporales (id_cronograma, nombre_unidad, orden_unidad, fecha_inicio, fecha_fin)
         VALUES ($1, $2, $3, $4, $5) RETURNING id_unidad_temporal AS id`,
        [cronograma, `Unidad ${i + 1}`, i + 1, inicio, fin],
      );
      unidades.push({ id: rows[0].id, inicio, fin });
    }

    const conexionApp = new URL(url);
    conexionApp.searchParams.set(
      'options',
      '-c role=dev_backend -c timezone=UTC',
    );
    process.env.DATABASE_URL = conexionApp.toString();
    app = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [
        { provide: ProgresoRepository, useClass: PrismaProgresoRepository },
      ],
    }).compile();
    await app.init();
    repositorio = app.get(ProgresoRepository);
    const parametros = {
      obtenerSnapshot: () => Promise.resolve(PARAMETROS as never),
    };
    const servicioUnidades = {
      listar: () =>
        Promise.resolve(
          unidades.map((u, i) => ({
            id_unidad_temporal: u.id,
            nombre_unidad: `Unidad ${i + 1}`,
            orden_unidad: i + 1,
            inicio: u.inicio,
            fin: u.fin,
            inicio_instante: new Date(`${u.inicio}T00:00:00-05:00`),
            fin_instante: new Date(
              Date.parse(`${u.fin}T00:00:00-05:00`) + 86_400_000,
            ),
          })),
        ),
    };
    logros = new EvaluarLogrosUseCase(
      repositorio,
      parametros,
      { obtenerFrecuencia: () => Promise.resolve(3) },
      servicioUnidades as never,
    );
    cerrar = new CerrarUnidadTemporalUseCase(
      repositorio,
      servicioUnidades as never,
      {
        diasConInteraccion: () => Promise.resolve(dias),
        instantesConInteraccion: () =>
          Promise.resolve(dias.map((d) => new Date(`${d}T12:00:00-05:00`))),
      },
      new CalcularPuntajeProgresoUseCase(parametros),
      new ClasificarNivelProgresoUseCase(parametros),
      logros,
      new GenerarRetroalimentacionUseCase(repositorio),
    );
  });

  afterAll(async () => {
    await app?.close();
    await sql?.end();
    variables.forEach((key, i) => {
      const valor = original[i];
      if (valor === undefined) delete process.env[key];
      else process.env[key] = valor;
    });
  });

  async function estudiante(): Promise<string> {
    const id = randomUUID();
    await sql.query(
      `INSERT INTO usuario.usuarios
         (id_usuario, correo_electronico, contrasena_hash, estado_registro,
          consentimiento_aceptado, registro_consumo_aceptado, id_consentimiento, fecha_registro)
       VALUES ($1, $2, $3, 'REGISTRO_COMPLETO', true, true, $4, now())`,
      [id, `${id}@example.test`, randomUUID(), consentimiento],
    );
    return id;
  }

  /** Valores definitivos de RF-58 y RF-67 que el motor ya habría dejado. */
  async function definitivos(
    id: string,
    unidad: string,
    tendencia: string,
    adherencia: number,
  ): Promise<void> {
    await sql.query(
      `INSERT INTO seguimiento.tendencias_consumo
         (id_usuario, id_unidad_temporal, tendencia, causa, tipo_valor, version_regla,
          parametros_usados, referencia_datos_fuente, timestamp_calculo)
       VALUES ($1, $2, $3::seguimiento.tendencia_enum,
               CASE WHEN $3 = 'NO_CALCULADA' THEN 'DATOS_INSUFICIENTES'::seguimiento.causa_no_calculada_enum END,
               'DEFINITIVO', seguimiento.fn_regla_vigente('TENDENCIA_CONSUMO'), '{}', '{}', now())`,
      [id, unidad, tendencia],
    );
    await sql.query(
      `INSERT INTO seguimiento.adherencia_global
         (id_usuario, id_unidad_temporal, indice, componente_chat, componente_diario,
          causa_gamificacion, causa_notificaciones, pesos_efectivos, tipo_valor, version_regla,
          parametros_usados, referencia_datos_fuente, timestamp_calculo)
       VALUES ($1, $2, $3, $3, $3, 'MODULO_DESACTIVADO', 'MODULO_DESACTIVADO', '{}', 'DEFINITIVO', seguimiento.fn_regla_vigente('ADHERENCIA_GLOBAL'), '{}', '{}', now())`,
      [id, unidad, adherencia],
    );
  }

  const cierres = async (id: string) =>
    (
      await sql.query<ResumenCierre>(
        `SELECT c.sin_participacion, p.puntaje::float8 AS puntaje, n.nivel::text AS nivel,
                r.mensaje IS NOT NULL AS con_mensaje
           FROM seguimiento.cierres_unidad c
           LEFT JOIN seguimiento.puntajes_progreso p USING (id_usuario, id_unidad_temporal)
           LEFT JOIN seguimiento.niveles_progreso n USING (id_usuario, id_unidad_temporal)
           LEFT JOIN seguimiento.retroalimentaciones r USING (id_usuario, id_unidad_temporal)
          WHERE c.id_usuario = $1 ORDER BY c.orden_unidad`,
        [id],
      )
    ).rows;

  it('el rol de la aplicación puede ejecutar las funciones nuevas', async () => {
    const {
      rows: [permisos],
    } = await sql.query<Record<string, boolean>>(
      `SELECT has_function_privilege('dev_backend', 'seguimiento.fn_unidades_cierre_incompleto(uuid)', 'EXECUTE') AS incompleto,
              has_function_privilege('dev_backend', 'seguimiento.fn_registrar_cierre_unidad(uuid,uuid,integer,uuid,timestamptz,boolean)', 'EXECUTE') AS cierre`,
    );
    expect(permisos).toEqual({ incompleto: true, cierre: true });
  });

  it('cierra la unidad con puntaje, nivel, mensaje y logros, y repetirlo no cambia nada', async () => {
    const id = await estudiante();
    dias = ['2026-12-03'];
    await definitivos(id, unidades[0].id, 'REDUCCION', 90);
    await sql.query(
      `INSERT INTO seguimiento.distribuciones_emocionales
         (id_usuario, periodo_agrupacion, periodo_referencia, distribucion, total_entradas,
          total_entradas_excluidas, version_regla, parametros_usados, referencia_datos_fuente, timestamp_calculo)
       VALUES ($1, 'POR_UNIDAD_CRONOGRAMA', $2, '[{"categoria":"MOTIVADO","n_entradas":3,"porcentaje":100}]', 3, 0,
               seguimiento.fn_regla_vigente('DISTRIBUCION_EMOCIONAL'), '{}', '{}', now())`,
      [id, unidades[0].id],
    );
    const unidad = {
      id_unidad_temporal: unidades[0].id,
      orden_unidad: 1,
      cerrada: false,
    };
    jest
      .spyOn(repositorio, 'unidadesPorCerrar')
      .mockResolvedValueOnce([unidad]);

    const primero = await cerrar.registrarDefinitivos(id, AHORA);
    expect(primero.cerradas).toBe(1);
    expect(await cierres(id)).toEqual([
      {
        sin_participacion: false,
        puntaje: 96,
        nivel: 'CONSOLIDADO',
        con_mensaje: true,
      },
    ]);

    jest
      .spyOn(repositorio, 'unidadesPorCerrar')
      .mockResolvedValueOnce([{ ...unidad, cerrada: true }]);
    const segundo = await cerrar.registrarDefinitivos(id, AHORA);
    expect(segundo.cerradas).toBe(0);
    expect(await cierres(id)).toHaveLength(1);

    const { rows: hitos } = await sql.query(
      `SELECT codigo_logro FROM seguimiento.hitos_logro WHERE id_usuario = $1 ORDER BY 1`,
      [id],
    );
    // Sin datos de sesiones ni de uso diario solo cuenta el puntaje (LOG-05).
    expect(hitos).toEqual([{ codigo_logro: 'LOG-05' }]);

    const mis = await new ConsultarLogrosUseCase(repositorio).execute(id);
    expect(mis).toMatchObject({ total_catalogo: 6, total_alcanzados: 1 });
    expect(mis.logros.find((l) => l.codigo === 'LOG-05')).toMatchObject({
      alcanzado: true,
      fecha_cumplimiento: '2026-12-20',
      condicion: expect.stringContaining('puntaje') as unknown,
    });
    expect(mis.logros.find((l) => l.codigo === 'LOG-01')).toMatchObject({
      alcanzado: false,
      fecha_cumplimiento: null,
      condicion: null,
    });

    const ultimo = await new ConsultarUltimoCierreUseCase(repositorio).execute(
      id,
    );
    expect(ultimo).toMatchObject({
      nombre_unidad: 'Unidad 1',
      puntaje: 96,
      nivel: 'CONSOLIDADO',
      sin_participacion: false,
      retroalimentacion: { version_plantilla: 1, provisional: true },
      logros: [{ codigo: 'LOG-05' }],
    });
  });

  it('una unidad sin participación queda con 0.0, INICIAL, la marca y sin logros', async () => {
    const id = await estudiante();
    dias = ['2026-12-20']; // fuera de la unidad 2
    await definitivos(id, unidades[1].id, 'NO_CALCULADA', 0);
    jest
      .spyOn(repositorio, 'unidadesPorCerrar')
      .mockResolvedValueOnce([
        { id_unidad_temporal: unidades[1].id, orden_unidad: 2, cerrada: false },
      ]);

    await cerrar.registrarDefinitivos(id, AHORA);

    expect(await cierres(id)).toEqual([
      {
        sin_participacion: true,
        puntaje: 0,
        nivel: 'INICIAL',
        con_mensaje: true,
      },
    ]);
    const { rows } = await sql.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM seguimiento.hitos_logro WHERE id_usuario = $1`,
      [id],
    );
    expect(rows[0].n).toBe(0);
  });

  it('un logro ya alcanzado no se repite desde el evento ni desde el cierre', async () => {
    const id = await estudiante();
    const nuevos = async () =>
      repositorio.registrarLogros(
        id,
        null,
        [
          {
            codigo_logro: 'LOG-01',
            indicador_base: 'RACHA',
            valor_alcanzado: 7,
          },
        ],
        {
          version_regla: 'RF-72_v1.3',
          parametros_usados: {},
          referencia_datos_fuente: {},
        },
        AHORA,
      );
    expect(await nuevos()).toEqual(['LOG-01']);
    expect(await nuevos()).toEqual([]);
  });

  it('una cadena incompleta se detecta y se completa sin duplicar el cierre', async () => {
    const id = await estudiante();
    dias = ['2026-12-10'];
    await definitivos(id, unidades[1].id, 'ESTABLE', 60);
    // Cierre registrado, pero el proceso se cayó antes del mensaje.
    await sql.query(
      `SELECT seguimiento.fn_registrar_cierre_unidad($1, $2, 0, NULL, $3, false)`,
      [id, unidades[1].id, AHORA],
    );
    const { rows } = await sql.query(
      `SELECT r_orden_unidad FROM seguimiento.fn_unidades_cierre_incompleto($1)`,
      [id],
    );
    expect(rows).toEqual([{ r_orden_unidad: 2 }]);
    jest
      .spyOn(repositorio, 'unidadesPorCerrar')
      .mockResolvedValueOnce([
        { id_unidad_temporal: unidades[1].id, orden_unidad: 2, cerrada: true },
      ]);

    const r = await cerrar.registrarDefinitivos(id, AHORA);

    expect(r.cerradas).toBe(0);
    const [cierre] = await cierres(id);
    expect(cierre).toMatchObject({
      sin_participacion: false,
      nivel: 'AVANZADO',
      con_mensaje: true,
    });
    const { rows: vacio } = await sql.query(
      `SELECT 1 FROM seguimiento.fn_unidades_cierre_incompleto($1)`,
      [id],
    );
    expect(vacio).toEqual([]);
  });
});
