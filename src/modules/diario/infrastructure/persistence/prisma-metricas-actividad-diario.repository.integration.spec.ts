import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { BullMqMetricasActividadDiarioWorker } from '../messaging/bullmq-metricas-actividad-diario.worker';
import { PrismaCronogramaUbicacionAdapter } from '../../../cronograma/infrastructure/persistence/prisma-cronograma-ubicacion.adapter';
import { ProcesarMetricasDiarioUseCase } from '../../application/use-cases/procesar-metricas-diario.use-case';
import { ConsultarMetricasActividadDiarioUseCase } from '../../application/use-cases/consultar-metricas-actividad-diario.use-case';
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
      GRANT SELECT ON public.rf50_fallos_fixture TO dev_backend;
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
    expect(await repo.procesar(id, eventos, 6, null)).toEqual({
      procesados: 0,
      fallo: true,
      codigo_error: 'P0001',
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
      repo.procesar(id, eventos, 6, null),
      repo.procesar(id, eventos, 6, null),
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
      expect(await repo.procesar(id, eventos, 6, null)).toEqual({
        procesados: 0,
        fallo: true,
        codigo_error: 'P0001',
      });
    }
    expect(await repo.procesar(id, eventos, 6, null)).toEqual({
      procesados: 0,
      fallo: false,
      codigo_error: null,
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
  async function asignar(
    id: string,
    duraciones: number[],
    inicio: string,
  ): Promise<{ unidades: string[]; asignacion: string; programa: string }> {
    const programa = randomUUID();
    const asignacion = randomUUID();
    const unidades = duraciones.map(() => randomUUID());
    await sql.query('BEGIN');
    try {
      // La plantilla sintética no necesita contenidos ni publicar un cronograma para ejercitar el motor temporal.
      await sql.query('SET LOCAL session_replication_role=replica');
      await sql.query(
        "INSERT INTO cronograma.cronogramas(id_cronograma,nombre_cronograma,estado,fecha_activacion) VALUES ($1,'Programa de prueba RF50','ACTIVO',now())",
        [programa],
      );
      let offset = 0;
      for (const [i, duracion] of duraciones.entries()) {
        await sql.query(
          `INSERT INTO cronograma.unidades_temporales(id_unidad_temporal,id_cronograma,nombre_unidad,orden_unidad,fecha_inicio,fecha_fin)
          VALUES ($1,$2,$3,$4,date '2026-11-02' + $5::integer,date '2026-11-02' + $6::integer)`,
          [
            unidades[i],
            programa,
            'Unidad de prueba ' + (i + 1),
            i + 1,
            offset,
            offset + duracion - 1,
          ],
        );
        offset += duracion;
      }
      await sql.query(
        'INSERT INTO cronograma.cronogramas_usuario (id_cronograma_usuario,id_usuario,id_cronograma,fecha_inicio_usuario) VALUES ($1,$2,$3,$4)',
        [asignacion, id, programa, inicio],
      );
      await sql.query('COMMIT');
      return { unidades, asignacion, programa };
    } catch (error) {
      await sql.query('ROLLBACK');
      throw error;
    }
  }

  async function recalcular(id: string, corte: string) {
    const cronograma = new PrismaCronogramaUbicacionAdapter(prisma);
    const proyeccion = await cronograma.unidadesEfectivasUsuario(
      id,
      new Date(corte),
    );
    await sql.query(
      'SELECT diario.recalcular_metricas($1,$2::jsonb,$3::timestamptz)',
      [
        id,
        proyeccion.tiene_cronograma
          ? JSON.stringify(proyeccion.unidades)
          : null,
        corte,
      ],
    );
    return proyeccion;
  }

  it('mantiene el récord al excluir entradas previas al programa y vuelve a incrementarlo con días válidos', async () => {
    const id = await crearUsuario();
    await insertarEntradas(id, [
      '2026-11-25T12:00:00-05:00',
      '2026-11-26T12:00:00-05:00',
      '2026-11-27T12:00:00-05:00',
    ]);
    expect(await repo.obtener(id, fecha)).toMatchObject({
      total_dias_activos: 3,
      racha_maxima_historica: 3,
    });

    await asignar(id, [14], '2026-11-30T00:00:00-05:00');
    expect(await repo.obtener(id, fecha)).toMatchObject({
      total_dias_activos: 0,
      racha_activa: 0,
      racha_maxima_historica: 3,
      calculo_completo: false,
    });

    await insertarEntradas(id, [
      '2026-11-30T13:00:00-05:00',
      '2026-12-01T13:00:00-05:00',
      '2026-12-02T13:00:00-05:00',
      '2026-12-03T13:00:00-05:00',
    ]);
    expect(
      await repo.obtener(id, new Date('2026-12-03T20:00:00Z')),
    ).toMatchObject({
      total_dias_activos: 4,
      racha_activa: 4,
      racha_maxima_historica: 4,
    });
  });

  it('respeta la hora exacta del corte colombiano y audita una entrada posterior del mismo día', async () => {
    const id = await crearUsuario();
    await asignar(id, [14], '2026-11-29T00:00:00-05:00');
    const eventos = await insertarEntradas(id, [
      '2026-11-29T23:30:00-05:00',
      '2026-11-30T00:10:00-05:00',
    ]);
    const corte = new Date('2026-11-30T05:00:00Z');
    expect(await repo.obtener(id, corte)).toMatchObject({
      total_dias_activos: 1,
      fecha_ultimo_dia_activo: '2026-11-29',
      racha_activa: 0,
      racha_maxima_historica: 1,
      calculo_completo: false,
    });
    const exclusiones = await sql.query<{ corresponde: boolean }>(
      `SELECT (a.detalle->'entradas_posteriores_al_corte') = jsonb_build_array(o.id_entrada) AS corresponde
       FROM diario.auditoria_entradas a
       JOIN diario.eventos_entrada o ON o.id_usuario = a.id_usuario
       WHERE a.tipo_evento = 'CALCULO_METRICAS_ACTIVIDAD' AND o.id_evento = $1`,
      [eventos[1]],
    );
    expect(exclusiones.rows).toEqual([{ corresponde: true }]);

    expect(
      await repo.obtener(id, new Date('2026-11-30T05:10:00Z')),
    ).toMatchObject({
      total_dias_activos: 2,
      fecha_ultimo_dia_activo: '2026-11-30',
      racha_activa: 2,
      racha_maxima_historica: 2,
      calculo_completo: true,
    });
  });

  it('conserva el inicio del programa al alinear otra cohorte y recalcula sus semanas vigentes', async () => {
    const id = await crearUsuario();
    const original = await asignar(id, [14], '2026-11-20T00:00:00-05:00');
    const nueva = await asignar(
      await crearUsuario(),
      [7],
      '2026-11-29T00:00:00-05:00',
    );
    const cohorte = randomUUID();
    await insertarEntradas(id, [
      '2026-11-27T12:00:00-05:00',
      '2026-11-28T12:00:00-05:00',
      '2026-11-29T12:00:00-05:00',
      '2026-11-30T12:00:00-05:00',
    ]);
    await recalcular(id, fecha.toISOString());
    expect(await repo.listarSemanales(id)).toMatchObject([
      { id_unidad_temporal: original.unidades[0], frecuencia_uso_semanal: 4 },
    ]);

    await sql.query('BEGIN');
    try {
      await sql.query('SET LOCAL session_replication_role=replica');
      await sql.query(
        `INSERT INTO administrativo.cohortes
          (id_cohorte, nombre_cohorte, fecha_inicio_programa, fecha_fin_programa, id_cronograma, creado_por)
         VALUES ($1,'Cohorte RF50','2026-11-29','2026-12-05',$2,$3)`,
        [cohorte, nueva.programa, id],
      );
      await sql.query(
        `INSERT INTO administrativo.cohorte_participantes (id_cohorte, id_usuario, estado, actualizado_por)
         VALUES ($1,$2,'ACTIVO',$2)`,
        [cohorte, id],
      );
      await sql.query('COMMIT');
    } catch (error) {
      await sql.query('ROLLBACK');
      throw error;
    }

    await sql.query(
      'SELECT administrativo.fn_alinear_cronograma_participante($1)',
      [id],
    );
    const { rows } = await sql.query<{ vigente: Date; inicio_programa: Date }>(
      `SELECT fecha_inicio_usuario AS vigente, fecha_inicio_programa AS inicio_programa
       FROM cronograma.cronogramas_usuario WHERE id_usuario = $1`,
      [id],
    );
    expect(rows).toEqual([
      {
        vigente: new Date('2026-11-29T05:00:00Z'),
        inicio_programa: new Date('2026-11-20T05:00:00Z'),
      },
    ]);
    await recalcular(id, fecha.toISOString());
    expect(await repo.obtener(id, fecha)).toMatchObject({
      total_dias_activos: 4,
      racha_activa: 4,
      racha_maxima_historica: 4,
      calculo_completo: true,
    });
    expect(await repo.listarSemanales(id)).toMatchObject([
      { id_unidad_temporal: nueva.unidades[0], frecuencia_uso_semanal: 2 },
    ]);
  });

  it('propaga la corrección de una fecha programada mientras la participación todavía no comienza', async () => {
    const id = await crearUsuario();
    await asignar(id, [7], '2099-11-20T00:00:00-05:00');
    await sql.query(
      `UPDATE cronograma.cronogramas_usuario
       SET fecha_inicio_usuario = '2099-11-24T00:00:00-05:00' WHERE id_usuario = $1`,
      [id],
    );
    const { rows } = await sql.query<{ fecha_inicio_programa: Date }>(
      'SELECT fecha_inicio_programa FROM cronograma.cronogramas_usuario WHERE id_usuario=$1',
      [id],
    );
    expect(rows[0].fecha_inicio_programa).toEqual(
      new Date('2099-11-24T05:00:00Z'),
    );
  });

  it.each([false, true])(
    'calcula solo la actividad general con dev_backend cuando no hay unidades (asignación %s)',
    async (asignado) => {
      const id = await crearUsuario();
      if (asignado) await asignar(id, [], '2026-11-20T00:00:00-05:00');
      const calendario = await new PrismaCronogramaUbicacionAdapter(
        prisma,
      ).unidadesEfectivasUsuario(id);
      expect(calendario).toEqual({
        tiene_cronograma: asignado,
        finalizado: false,
        unidades: [],
      });
      const eventos = await insertarEntradas(id, [
        '2026-11-29T12:00:00-05:00',
        '2026-11-30T12:00:00-05:00',
      ]);

      await sql.query('BEGIN');
      try {
        await sql.query('SET LOCAL ROLE dev_backend');
        const { rows } = await sql.query<{
          rol: string;
          procesados: number;
          fallo: boolean;
          codigo_error: string | null;
        }>(
          `SELECT current_user AS rol, lote.*
           FROM diario.procesar_lote_metricas_actividad($1,$2::bigint[],6,$3::jsonb) lote`,
          [id, eventos, asignado ? JSON.stringify(calendario.unidades) : null],
        );
        expect(rows).toEqual([
          {
            rol: 'dev_backend',
            procesados: 2,
            fallo: false,
            codigo_error: null,
          },
        ]);
        await sql.query('COMMIT');
      } catch (error) {
        await sql.query('ROLLBACK');
        throw error;
      }

      expect(await repo.listarSemanales(id)).toEqual([]);
      expect(await repo.obtener(id)).toMatchObject({
        total_dias_activos: 2,
        racha_maxima_historica: 2,
        calculo_completo: false,
      });
    },
  );

  it('conserva las semanas vigentes si se solicita un recálculo con un corte anterior', async () => {
    const id = await crearUsuario();
    const { unidades } = await asignar(id, [7, 7], '2026-11-02T00:00:00-05:00');
    await insertarEntradas(id, [
      '2026-11-05T12:00:00-05:00',
      '2026-11-08T12:00:00-05:00',
      '2026-11-09T12:00:00-05:00',
    ]);
    const actual = '2026-11-10T21:00:00Z';
    await recalcular(id, actual);
    const semanas = await repo.listarSemanales(id);
    expect(semanas).toMatchObject([
      { id_unidad_temporal: unidades[0], frecuencia_uso_semanal: 2 },
      { id_unidad_temporal: unidades[1], frecuencia_uso_semanal: 1 },
    ]);

    await recalcular(id, '2026-11-07T21:00:00Z');
    expect(await repo.listarSemanales(id)).toEqual(semanas);

    await expect(
      sql.query(
        'SELECT diario.recalcular_metricas($1,$2::jsonb,$3::timestamptz)',
        [id, '[]', actual],
      ),
    ).rejects.toMatchObject({ code: 'DR010' });
    expect(await repo.listarSemanales(id)).toEqual(semanas);
  });

  it('calcula unidades iniciadas con normalización diaria, porcentajes configurables y congelamiento al terminar', async () => {
    const id = await crearUsuario();
    const asignado = await asignar(id, [7, 7, 9], '2026-11-02T00:00:00-05:00');
    const corte = '2026-11-09T21:00:00Z';
    await insertarEntradas(id, [
      '2026-11-02T07:00:00-05:00',
      '2026-11-02T20:00:00-05:00',
      '2026-11-04T10:00:00-05:00',
      '2026-11-08T23:00:00-05:00',
      '2026-11-09T00:10:00-05:00',
    ]);
    const calendario = await recalcular(id, corte);
    expect(calendario).toMatchObject({
      tiene_cronograma: true,
      finalizado: false,
      unidades: [
        {
          id_unidad_temporal: asignado.unidades[0],
          fecha_inicio_efectiva: '2026-11-02',
          fecha_fin_efectiva: '2026-11-08',
        },
        {
          id_unidad_temporal: asignado.unidades[1],
          fecha_inicio_efectiva: '2026-11-09',
          fecha_fin_efectiva: '2026-11-15',
        },
        {
          id_unidad_temporal: asignado.unidades[2],
          fecha_inicio_efectiva: '2026-11-16',
          fecha_fin_efectiva: '2026-11-24',
        },
      ],
    });
    const inicial = await repo.listarSemanales(id);
    expect(inicial).toMatchObject([
      {
        dias_unidad: 7,
        frecuencia_uso_semanal: 3,
        porcentaje_cumplimiento_minimo: 100,
        porcentaje_cumplimiento_optimo: 42.9,
      },
      {
        dias_unidad: 7,
        frecuencia_uso_semanal: 1,
        porcentaje_cumplimiento_minimo: 100,
        porcentaje_cumplimiento_optimo: 14.3,
      },
    ]);
    await recalcular(id, corte);
    expect(await repo.listarSemanales(id)).toEqual(inicial);

    await sql.query(
      "UPDATE diario.parametros SET valor_entero = CASE clave WHEN 'frecuencia_minima_semanal' THEN 2 ELSE 6 END WHERE clave IN ('frecuencia_minima_semanal','frecuencia_optima_semanal')",
    );
    try {
      await recalcular(id, corte);
      expect(await repo.listarSemanales(id)).toMatchObject([
        {
          porcentaje_cumplimiento_minimo: 100,
          porcentaje_cumplimiento_optimo: 50,
        },
        {
          porcentaje_cumplimiento_minimo: 50,
          porcentaje_cumplimiento_optimo: 16.7,
        },
      ]);
    } finally {
      await sql.query(
        "UPDATE diario.parametros SET valor_entero = CASE clave WHEN 'frecuencia_minima_semanal' THEN 1 ELSE 7 END WHERE clave IN ('frecuencia_minima_semanal','frecuencia_optima_semanal')",
      );
    }

    await insertarEntradas(
      id,
      Array.from({ length: 9 }, (_, i) => `2026-11-${i + 16}T10:00:00-05:00`),
    );
    expect((await recalcular(id, '2026-11-25T12:00:00Z')).finalizado).toBe(
      true,
    );
    const final = await repo.listarSemanales(id);
    expect(final[2]).toMatchObject({
      dias_unidad: 9,
      frecuencia_uso_semanal: 9,
      porcentaje_cumplimiento_optimo: 100,
    });
    const evento = await insertarEntradas(id, ['2026-11-25T10:00:00-05:00']);
    const proceso = new ProcesarMetricasDiarioUseCase(
      repo,
      new PrismaCronogramaUbicacionAdapter(prisma),
    );
    await proceso.execute(id, evento, 6);
    const lectura = await new ConsultarMetricasActividadDiarioUseCase(
      repo,
    ).obtener(id);
    expect(lectura.metricas_semanales).toEqual(final);
    expect(lectura.total_dias_activos).toBe(14);
  });

  it('excluye solo las horas pausadas y retira la unidad que dejó de estar iniciada', async () => {
    const id = await crearUsuario();
    const asignado = await asignar(id, [7, 7], '2026-11-02T14:00:00-05:00');
    const corte = '2026-11-11T22:00:00Z';
    await insertarEntradas(id, [
      '2026-11-02T15:00:00-05:00',
      '2026-11-08T09:00:00-05:00',
      '2026-11-08T15:00:00-05:00',
      '2026-11-09T11:00:00-05:00',
      '2026-11-10T15:00:00-05:00',
    ]);
    await recalcular(id, corte);
    expect(await repo.listarSemanales(id)).toHaveLength(2);

    await sql.query('BEGIN');
    try {
      await sql.query('SET LOCAL session_replication_role=replica');
      await sql.query(
        `INSERT INTO cronograma.pausas_administrativas
          (id_usuario,id_cronograma_usuario,fecha_inicio_pausa,fecha_fin_pausa,motivo_pausa,id_usuario_administrativo)
          VALUES ($1,$2,'2026-11-08T10:00:00-05:00','2026-11-12T10:00:00-05:00','Pausa de prueba',$1)`,
        [id, asignado.asignacion],
      );
      await sql.query('COMMIT');
    } catch (error) {
      await sql.query('ROLLBACK');
      throw error;
    }
    const calendario = await recalcular(id, corte);
    expect(calendario.unidades).toMatchObject([
      { fecha_inicio_efectiva: '2026-11-02', fecha_fin_efectiva: '2026-11-12' },
      { fecha_inicio_efectiva: '2026-11-13', fecha_fin_efectiva: '2026-11-20' },
    ]);
    expect(await repo.listarSemanales(id)).toMatchObject([
      { id_unidad_temporal: asignado.unidades[0], frecuencia_uso_semanal: 2 },
    ]);
    expect(await repo.obtener(id, new Date(corte))).toMatchObject({
      total_dias_activos: 4,
      racha_maxima_historica: 3,
    });
  });

  it('propaga DR010 como fallo interno y revierte el recálculo si M-4 devuelve rangos incorrectos', async () => {
    const id = await crearUsuario();
    const plan = await asignar(id, [7], '2026-11-02T00:00:00-05:00');
    const corte = '2026-11-03T10:00:00Z';
    await recalcular(id, corte);
    const anterior = await repo.listarSemanales(id);
    const eventos = await insertarEntradas(id, ['2026-11-02T13:00:00-05:00']);
    expect(
      await repo.procesar(id, eventos, 6, [
        {
          id_unidad_temporal: plan.unidades[0],
          fecha_inicio_efectiva: '2026-11-01',
          fecha_fin_efectiva: '2026-11-08',
        },
      ]),
    ).toEqual({ procesados: 0, fallo: true, codigo_error: 'DR010' });
    expect(await repo.listarSemanales(id)).toEqual(anterior);
    const fallo = await sql.query<{
      ultimo_error: string;
      procesado_en: Date | null;
    }>(
      'SELECT ultimo_error,procesado_en FROM diario.eventos_entrada WHERE id_evento=$1',
      [eventos[0]],
    );
    expect(fallo.rows[0]).toEqual({
      ultimo_error: 'RF50_SQL_DR010',
      procesado_en: null,
    });
  });

  const pruebaRedis = process.env.DIARIO_METRICAS_TEST_REDIS_URL ? it : it.skip;
  pruebaRedis(
    'BullMQ reintenta un lote fallido y calcula las semanas iniciadas',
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
      const { unidades } = await asignar(
        id,
        [7, 7],
        '2026-11-23T00:00:00-05:00',
      );
      const eventos = await insertarEntradas(id, ['2026-11-30T00:10:00-05:00']);
      await sql.query('INSERT INTO public.rf50_fallos_fixture VALUES ($1)', [
        id,
      ]);
      process.env.DIARIO_METRICAS_REDIS_URL = redis;
      const adaptador = new PrismaCronogramaUbicacionAdapter(prisma);
      const cronograma = {
        unidadesEfectivasUsuario: (usuario: string) =>
          adaptador.unidadesEfectivasUsuario(usuario),
      };
      let primerIntento = true;
      const consultarCronograma = jest
        .spyOn(cronograma, 'unidadesEfectivasUsuario')
        .mockImplementation((usuario) => {
          if (usuario === id && primerIntento) {
            primerIntento = false;
            return Promise.reject(new Error('M-4 de prueba'));
          }
          return adaptador.unidadesEfectivasUsuario(usuario);
        });
      const worker = new BullMqMetricasActividadDiarioWorker(
        repo,
        new ProcesarMetricasDiarioUseCase(repo, cronograma),
      );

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
        expect(await repo.listarSemanales(id)).toEqual([]);
        await sql.query(
          'DELETE FROM public.rf50_fallos_fixture WHERE id_usuario=$1',
          [id],
        );
        const completado = await esperarEstado((fila) => fila.procesado);
        expect(completado.intentos).toBe(2);
        expect(
          consultarCronograma.mock.calls.filter(([usuario]) => usuario === id),
        ).toHaveLength(2);
        expect(await repo.listarSemanales(id)).toMatchObject([
          { id_unidad_temporal: unidades[0], frecuencia_uso_semanal: 0 },
          {
            id_unidad_temporal: unidades[1],
            frecuencia_uso_semanal: 1,
            porcentaje_cumplimiento_minimo: 100,
            porcentaje_cumplimiento_optimo: 14.3,
          },
        ]);
      } finally {
        await worker.onModuleDestroy();
        if (configOriginal === undefined)
          delete process.env.DIARIO_METRICAS_REDIS_URL;
        else process.env.DIARIO_METRICAS_REDIS_URL = configOriginal;
      }
    },
  );
});
