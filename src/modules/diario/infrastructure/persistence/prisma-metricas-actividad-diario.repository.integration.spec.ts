import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { BullMqMetricasActividadDiarioWorker } from '../messaging/bullmq-metricas-actividad-diario.worker';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { PrismaMetricasActividadDiarioRepository } from './prisma-metricas-actividad-diario.repository';

const url = process.env.DIARIO_METRICAS_TEST_DATABASE_URL;
const conPostgres = url ? describe : describe.skip;
jest.setTimeout(60_000);

conPostgres('RF-50 con PostgreSQL temporal', () => {
  const fecha = new Date('2026-11-30T19:00:00Z');
  const previo = new Date('2026-11-28T22:00:00Z');
  let sql: Client;
  let prisma: PrismaService;
  let repo: PrismaMetricasActividadDiarioRepository;
  let consentimiento: string;
  const databaseOriginal = process.env.DATABASE_URL;

  beforeAll(async () => {
    if (!url) throw new Error('Falta la URL de prueba.');
    const destino = new URL(url);
    if (
      destino.hostname !== '127.0.0.1' ||
      !destino.pathname.startsWith('/brisa_diario_rf50')
    ) {
      throw new Error(
        'La integración requiere una base RF-50 temporal de localhost.',
      );
    }

    process.env.DATABASE_URL = url;
    sql = new Client({ connectionString: url });
    await sql.connect();
    prisma = new PrismaService();
    await prisma.$connect();
    repo = new PrismaMetricasActividadDiarioRepository(prisma);

    const documento = await sql.query<{ id_consentimiento: string }>(
      `INSERT INTO usuario.consentimientos (version_consentimiento, url_contenido, titulo)
       VALUES ($1, 'https://example.test/rf50', 'Consentimiento de prueba') RETURNING id_consentimiento`,
      ['rf50-' + randomUUID().slice(0, 8)],
    );
    consentimiento = documento.rows[0].id_consentimiento;
    await sql.query(`
      CREATE TABLE IF NOT EXISTS public.rf50_fallos_fixture (id_usuario uuid PRIMARY KEY);
      CREATE OR REPLACE FUNCTION public.rf50_fallar_fixture() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF EXISTS (SELECT 1 FROM public.rf50_fallos_fixture WHERE id_usuario = NEW.id_usuario) THEN
          RAISE EXCEPTION 'Fallo RF-50 de prueba';
        END IF;
        RETURN NEW;
      END $$;
      CREATE OR REPLACE TRIGGER rf50_fallar_fixture BEFORE INSERT OR UPDATE
      ON diario.metricas_actividad_usuario FOR EACH ROW EXECUTE FUNCTION public.rf50_fallar_fixture();
    `);
  });

  afterAll(async () => {
    try {
      await sql?.query(`
        DROP TRIGGER IF EXISTS rf50_fallar_fixture ON diario.metricas_actividad_usuario;
        DROP FUNCTION IF EXISTS public.rf50_fallar_fixture();
        DROP TABLE IF EXISTS public.rf50_fallos_fixture;
      `);
    } finally {
      await prisma?.$disconnect();
      await sql?.end();
      if (databaseOriginal === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = databaseOriginal;
    }
  });

  async function crearUsuario(): Promise<string> {
    const id = randomUUID();
    await sql.query(
      `INSERT INTO usuario.usuarios
        (id_usuario, correo_electronico, contrasena_hash, estado_registro, consentimiento_aceptado,
         registro_consumo_aceptado, id_consentimiento)
       VALUES ($1, $2, 'fixture', 'REGISTRO_COMPLETO', true, true, $3)`,
      [id, id + '@example.test', consentimiento],
    );
    return id;
  }

  async function insertarEntradas(
    idUsuario: string,
    fechas: string[],
  ): Promise<string[]> {
    await sql.query('BEGIN');
    try {
      await sql.query(
        'ALTER TABLE diario.entradas DISABLE TRIGGER trg_entrada_antes_insert',
      );
      const entradas = await sql.query<{ id_entrada: string }>(
        `WITH filas AS (
           INSERT INTO diario.entradas
             (id_usuario, codigo_estado, version_catalogo_estado, nivel_deseo_consumo, fecha_hora_registro)
           SELECT $1, 'NEUTRO', 1, 2, d FROM unnest($2::timestamptz[]) d
           RETURNING id_entrada
         )
         INSERT INTO diario.entradas_contenido (id_entrada, contenido_texto)
         SELECT id_entrada, 'Entrada de prueba' FROM filas RETURNING id_entrada`,
        [idUsuario, fechas],
      );
      await sql.query('SET CONSTRAINTS ALL IMMEDIATE');
      await sql.query(
        'ALTER TABLE diario.entradas ENABLE TRIGGER trg_entrada_antes_insert',
      );
      const eventos = await sql.query<{ id: string }>(
        'SELECT id_evento::text AS id FROM diario.eventos_entrada WHERE id_entrada = ANY($1::uuid[]) ORDER BY id_evento',
        [entradas.rows.map(({ id_entrada }) => id_entrada)],
      );
      await sql.query('COMMIT');
      return eventos.rows.map(({ id }) => id);
    } catch (error) {
      await sql.query('ROLLBACK');
      throw error;
    }
  }

  it('deduplica por día colombiano, reinicia hoy y recupera la entrada tardía antes del worker', async () => {
    const estudiante = await crearUsuario();
    const otraPersona = await crearUsuario();
    await insertarEntradas(otraPersona, ['2026-11-30T02:00:00-05:00']);
    const antiguos = await insertarEntradas(estudiante, [
      '2026-11-25T12:00:00-05:00',
      '2026-11-26T12:00:00-05:00',
      '2026-11-27T12:00:00-05:00',
      '2026-11-28T12:00:00-05:00',
      '2026-11-29T21:00:00-05:00',
      '2026-11-29T23:30:00-05:00',
    ]);
    await sql.query(
      'UPDATE diario.eventos_entrada SET procesado_en = now() WHERE id_evento = ANY($1::bigint[])',
      [antiguos],
    );

    const hastaAyer = await repo.obtener(estudiante, fecha);
    expect(hastaAyer).toMatchObject({
      total_dias_activos: 5,
      racha_activa: 0,
      racha_maxima_historica: 5,
    });
    const repetida = await repo.obtener(estudiante, fecha);
    expect(repetida).toEqual(hastaAyer);
    await insertarEntradas(estudiante, ['2026-11-30T00:10:00-05:00']);
    const hoy = await repo.obtener(estudiante, fecha);
    expect(hoy).toMatchObject({
      total_dias_activos: 6,
      racha_activa: 6,
      racha_maxima_historica: 6,
    });
    expect(await repo.obtener(estudiante, fecha)).toEqual(hoy);
    const historica = await repo.obtener(estudiante, previo);
    expect(historica).toMatchObject({
      total_dias_activos: 4,
      racha_activa: 4,
      racha_maxima_historica: 4,
    });
    expect(await repo.obtener(estudiante, fecha)).toEqual(hoy);
  });

  it('devuelve ceros para un estudiante sin entradas y ofrece un contrato de evento sin texto', async () => {
    const idUsuario = await crearUsuario();
    expect(await repo.obtener(idUsuario, fecha)).toMatchObject({
      total_dias_activos: 0,
      racha_activa: 0,
      racha_maxima_historica: 0,
      fecha_ultimo_dia_activo: null,
    });
    const [id] = await insertarEntradas(idUsuario, [
      '2026-11-30T00:10:00-05:00',
    ]);
    const pendientes = await repo.listarPendientes(200, 6);
    const mensaje = pendientes.find(
      (evento) => evento.idEvento === id,
    )?.mensaje;
    expect(mensaje?.payload.id_entrada).toMatch(/^[a-f0-9-]{36}$/);
    expect(mensaje).toEqual({
      evento: 'ENTRADA_REGISTRADA',
      version_evento: '1.0',
      payload: {
        id_usuario: idUsuario,
        id_entrada: mensaje?.payload.id_entrada,
        fecha_hora_registro: '2026-11-30T05:10:00.000Z',
        fecha_local: '2026-11-30',
      },
    });
    await sql.query('BEGIN');
    try {
      await sql.query(
        'SELECT id_evento FROM diario.eventos_entrada WHERE id_evento=$1 FOR UPDATE',
        [id],
      );
      expect(
        (await repo.listarPendientes(200, 6)).some(
          (evento) => evento.idEvento === id,
        ),
      ).toBe(false);
    } finally {
      await sql.query('ROLLBACK');
    }
  });

  it('reintenta tras un error transitorio, procesa a la vez por usuario y preserva el cálculo ante fallos', async () => {
    const id = await crearUsuario();
    const anterior = await repo.obtener(id, fecha);
    const eventos = await insertarEntradas(id, [
      '2026-11-29T23:30:00-05:00',
      '2026-11-30T00:10:00-05:00',
    ]);
    await sql.query('INSERT INTO public.rf50_fallos_fixture VALUES ($1)', [id]);
    expect(await repo.procesar(id, eventos, 6)).toEqual({
      procesados: 0,
      fallo: true,
    });
    const persistida = await sql.query<{ total_dias_activos: number }>(
      'SELECT total_dias_activos FROM diario.metricas_actividad_usuario WHERE id_usuario=$1',
      [id],
    );
    expect(persistida.rows[0].total_dias_activos).toBe(
      anterior.total_dias_activos,
    );
    await sql.query(
      'DELETE FROM public.rf50_fallos_fixture WHERE id_usuario=$1',
      [id],
    );
    const concurrentes = await Promise.all([
      repo.procesar(id, eventos, 6),
      repo.procesar(id, eventos, 6),
    ]);
    expect(concurrentes.map((r) => r.procesados).sort()).toEqual([0, 2]);
    const outbox = await sql.query<{
      intentos: number;
      procesado: boolean;
      ultimo_error: string | null;
    }>(
      'SELECT intentos, procesado_en IS NOT NULL AS procesado, ultimo_error FROM diario.eventos_entrada WHERE id_usuario=$1',
      [id],
    );
    expect(outbox.rows).toEqual(
      Array.from({ length: 2 }, () => ({
        intentos: 2,
        procesado: true,
        ultimo_error: null,
      })),
    );
    expect(await repo.obtener(id, fecha)).toMatchObject({
      total_dias_activos: 2,
      racha_activa: 2,
    });
    const auditoria = await sql.query<{
      detalle: { entradas_procesadas: number };
    }>(
      "SELECT detalle FROM diario.auditoria_entradas WHERE id_usuario=$1 AND tipo_evento='CALCULO_METRICAS_ACTIVIDAD'",
      [id],
    );
    expect(
      auditoria.rows.some(({ detalle }) => detalle.entradas_procesadas === 2),
    ).toBe(true);
  });

  it('conserva ultimo_error cuando se agotan los cinco reintentos', async () => {
    const id = await crearUsuario();
    const eventos = await insertarEntradas(id, ['2026-11-30T00:10:00-05:00']);
    await sql.query('INSERT INTO public.rf50_fallos_fixture VALUES ($1)', [id]);
    for (let i = 0; i < 6; i++) {
      expect(await repo.procesar(id, eventos, 6)).toEqual({
        procesados: 0,
        fallo: true,
      });
    }
    expect(await repo.procesar(id, eventos, 6)).toEqual({
      procesados: 0,
      fallo: false,
    });
    expect(
      (await repo.listarPendientes(200, 6)).some((evento) =>
        eventos.includes(evento.idEvento),
      ),
    ).toBe(false);
    const outbox = await sql.query(
      'SELECT intentos, procesado_en, ultimo_error FROM diario.eventos_entrada WHERE id_usuario=$1',
      [id],
    );
    expect(outbox.rows).toEqual([
      { intentos: 6, procesado_en: null, ultimo_error: 'RF50_SQL_P0001' },
    ]);
  });
  const pruebaRedis = process.env.DIARIO_METRICAS_TEST_REDIS_URL ? it : it.skip;
  pruebaRedis(
    'BullMQ aplica backoff y reintenta un lote real después de un fallo',
    async () => {
      const redis = process.env.DIARIO_METRICAS_TEST_REDIS_URL;
      if (
        !redis ||
        new URL(redis).hostname !== '127.0.0.1' ||
        new URL(redis).port !== '56379'
      ) {
        throw new Error('La prueba necesita el Redis temporal de localhost.');
      }

      const configOriginal = process.env.DIARIO_METRICAS_REDIS_URL;
      const id = await crearUsuario();
      const eventos = await insertarEntradas(id, ['2026-11-30T00:10:00-05:00']);
      await sql.query('INSERT INTO public.rf50_fallos_fixture VALUES ($1)', [
        id,
      ]);
      process.env.DIARIO_METRICAS_REDIS_URL = redis;
      const worker = new BullMqMetricasActividadDiarioWorker(repo);

      async function esperarEstado(
        estado: (fila: { procesado: boolean; intentos: number }) => boolean,
      ) {
        const hasta = Date.now() + 15_000;
        while (Date.now() < hasta) {
          await worker.encolarPendientes();
          const {
            rows: [fila],
          } = await sql.query<{ procesado: boolean; intentos: number }>(
            'SELECT procesado_en IS NOT NULL AS procesado, intentos FROM diario.eventos_entrada WHERE id_evento=$1',
            [eventos[0]],
          );
          if (estado(fila)) return fila;
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        throw new Error('El lote no llegó al estado esperado.');
      }

      try {
        worker.onApplicationBootstrap();
        const fallo = await esperarEstado(
          (fila) => !fila.procesado && fila.intentos > 0,
        );
        expect(fallo.intentos).toBe(1);
        await sql.query(
          'DELETE FROM public.rf50_fallos_fixture WHERE id_usuario=$1',
          [id],
        );
        const completado = await esperarEstado((fila) => fila.procesado);
        expect(completado.intentos).toBe(2);
      } finally {
        await worker.onModuleDestroy();
        if (configOriginal === undefined)
          delete process.env.DIARIO_METRICAS_REDIS_URL;
        else process.env.DIARIO_METRICAS_REDIS_URL = configOriginal;
      }
    },
  );
});
