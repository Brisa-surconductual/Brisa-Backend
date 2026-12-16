import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import { Client } from 'pg';
import { PrismaModule } from '../../../../../prisma/prisma.module';
import { DiarioModule } from '../../../diario/diario.module';
import { ConsolidacionDiarioPort } from '../../application/ports/consolidacion-diario.port';
import { FuenteDiarioPort } from '../../application/ports/fuentes-adherencia.port';
import { ConsolidarEntradasDiarioUseCase } from '../../application/use-cases/consolidar-entradas-diario.use-case';
import { FuenteDiarioRf51Adapter } from '../integration/fuentes-adherencia.adapter';
import { PrismaConsolidacionDiarioRepository } from './prisma-consolidacion-diario.repository';
import { ProcesoDiarioCron } from '../cron/proceso-diario.cron';

// RF-54: lista de pendientes y consolidación. Se prueba contra PostgreSQL.
const url = process.env.SEGUIMIENTO_DIARIO_TEST_DATABASE_URL;
const conPostgres = url ? describe : describe.skip;

jest.setTimeout(60_000);

conPostgres('RF-54 consolidación del diario con PostgreSQL', () => {
  let sql: Client;
  let consentimiento: string;
  let app: TestingModule;
  let consolidar: ConsolidarEntradasDiarioUseCase;
  const variables = [
    'DATABASE_URL',
    'INTERNAL_MODULE_API_KEY_HASH_SEGUIM',
    'INTERNAL_MODULE_API_KEY_HASH_CHAT',
  ];
  const original = variables.map((key) => process.env[key]);

  beforeAll(async () => {
    if (!url) throw new Error('Falta la conexión de pruebas.');
    const destino = new URL(url);
    if (
      destino.hostname !== '127.0.0.1' ||
      !/^\/brisa_diario_rf\d+/u.test(destino.pathname)
    ) {
      throw new Error('La integración requiere PostgreSQL local de pruebas.');
    }
    sql = new Client({ connectionString: url });
    await sql.connect();
    const documento = await sql.query<{ id_consentimiento: string }>(
      `INSERT INTO usuario.consentimientos (version_consentimiento, url_contenido, titulo)
       VALUES ($1, 'https://example.test/rf54', 'Consentimiento de prueba')
       RETURNING id_consentimiento`,
      ['rf54-' + randomUUID().slice(0, 8)],
    );
    consentimiento = documento.rows[0].id_consentimiento;
    await sql.query(
      `INSERT INTO cronograma.modulos_sistema (codigo_modulo, nombre_modulo, activo)
       VALUES ('SEGUIM', 'Seguimiento', true)
       ON CONFLICT (codigo_modulo) DO UPDATE SET activo = true`,
    );

    const conexionApp = new URL(url);
    conexionApp.searchParams.set(
      'options',
      '-c role=dev_backend -c timezone=UTC',
    );
    process.env.DATABASE_URL = conexionApp.toString();
    for (const clave of variables.slice(1)) {
      process.env[clave] = createHash('sha256')
        .update(randomBytes(32))
        .digest('hex');
    }
    app = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot({ global: true }),
        PrismaModule,
        DiarioModule,
      ],
      providers: [
        ConsolidarEntradasDiarioUseCase,
        {
          provide: ConsolidacionDiarioPort,
          useClass: PrismaConsolidacionDiarioRepository,
        },
        { provide: FuenteDiarioPort, useClass: FuenteDiarioRf51Adapter },
      ],
    })
      .overrideProvider(ProcesoDiarioCron)
      .useValue({})
      .compile();
    await app.init();
    consolidar = app.get(ConsolidarEntradasDiarioUseCase);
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

  async function usuario(): Promise<string> {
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

  /** Registra como lo hace la aplicación, con su rol. */
  async function registrar(id: string, nivel = 4): Promise<string> {
    await sql.query('SET ROLE dev_backend');
    try {
      await sql.query(
        `SELECT diario.registrar_entrada($1, 'Texto privado', 'NEUTRO', $2::smallint, false)`,
        [id, nivel],
      );
    } finally {
      await sql.query('RESET ROLE');
    }
    const {
      rows: [{ id_entrada }],
    } = await sql.query<{ id_entrada: string }>(
      `SELECT id_entrada FROM diario.entradas WHERE id_usuario = $1
       ORDER BY fecha_hora_registro DESC LIMIT 1`,
      [id],
    );
    return id_entrada;
  }

  async function pendientes(id: string) {
    const { rows } = await sql.query<Record<string, boolean>>(
      `SELECT id_entrada, intentos, ultimo_error,
              proximo_intento <= now() AS disponible
         FROM seguimiento.consolidaciones_diario_pendientes
        WHERE id_usuario = $1`,
      [id],
    );
    return rows as Record<string, unknown>[];
  }

  it('cada entrada registrada queda pendiente sin tocar el evento del diario', async () => {
    const id = await usuario();
    const entrada = await registrar(id);

    expect(await pendientes(id)).toEqual([
      {
        id_entrada: entrada,
        intentos: 0,
        ultimo_error: null,
        disponible: true,
      },
    ]);
    const { rows } = await sql.query<Record<string, boolean>>(
      `SELECT procesado_en, intentos, ultimo_error FROM diario.eventos_entrada
        WHERE id_entrada = $1`,
      [entrada],
    );
    expect(rows).toEqual([
      { procesado_en: null, intentos: 0, ultimo_error: null },
    ]);
  });

  it.each(['dev_backend', 'brisa_app'])(
    'el rol %s puede atender la lista de pendientes',
    async (rol) => {
      const {
        rows: [permisos],
      } = await sql.query<Record<string, boolean>>(
        `SELECT has_table_privilege($1, t, 'SELECT') AS leer,
                has_table_privilege($1, t, 'DELETE') AS quitar,
                has_column_privilege($1, t, 'intentos', 'UPDATE') AS contar
           FROM (SELECT 'seguimiento.consolidaciones_diario_pendientes' AS t) x`,
        [rol],
      );
      expect(permisos).toEqual({ leer: true, quitar: true, contar: true });
    },
  );

  async function limpiarPendientes(): Promise<void> {
    await sql.query(
      'DELETE FROM seguimiento.consolidaciones_diario_pendientes',
    );
  }

  async function m05(id: string) {
    const copia = await sql.query(
      `SELECT id_entrada, codigo_estado, version_catalogo_estado,
              nivel_deseo_consumo, deseo_no_seguro
         FROM seguimiento.entradas_diario WHERE id_usuario = $1`,
      [id],
    );
    const alertas = await sql.query(
      `SELECT origen, id_registro_origen FROM seguimiento.episodios_craving
        WHERE id_usuario = $1`,
      [id],
    );
    const cola = await sql.query(
      `SELECT fuentes::text AS fuentes, cardinality(ids_registro_origen) AS ids
         FROM seguimiento.cola_recalculo WHERE id_usuario = $1`,
      [id],
    );
    const bitacora = await sql.query(
      `SELECT estado::text AS estado, detalle_consolidacion AS detalle
         FROM seguimiento.bitacora_recalculo
        WHERE id_usuario = $1 AND tipo_proceso = 'CONSOLIDACION_DIARIO'`,
      [id],
    );
    return {
      copia: copia.rows,
      alertas: alertas.rows,
      cola: cola.rows,
      bitacora: bitacora.rows,
    };
  }

  it('consolida una sola vez, con alerta, recálculo y bitácora', async () => {
    await limpiarPendientes();
    const id = await usuario();
    const entrada = await registrar(id);

    await expect(consolidar.execute()).resolves.toEqual([
      expect.objectContaining({ id_entrada: entrada, resultado: 'EXITOSA' }),
    ]);
    await expect(consolidar.execute()).resolves.toEqual([]);

    expect(await m05(id)).toEqual({
      copia: [
        {
          id_entrada: entrada,
          codigo_estado: 'NEUTRO',
          version_catalogo_estado: 1,
          nivel_deseo_consumo: 4,
          deseo_no_seguro: false,
        },
      ],
      alertas: [{ origen: 'DIARIO', id_registro_origen: entrada }],
      cola: [{ fuentes: '{NUEVA_ENTRADA_DIARIO}', ids: 0 }],
      bitacora: [{ estado: 'EXITOSO', detalle: { resultado: 'EXITOSA' } }],
    });
    expect(await pendientes(id)).toEqual([]);
  });

  // El diario no depende del cronograma: una entrada cuenta aunque sea anterior.
  it('cuenta una entrada anterior al inicio del programa', async () => {
    await limpiarPendientes();
    const id = await usuario();
    const cronograma = randomUUID();
    await sql.query(
      `INSERT INTO cronograma.cronogramas (id_cronograma, nombre_cronograma, estado, fecha_activacion)
       VALUES ($1, $2, 'ACTIVO', now())`,
      [cronograma, 'rf54-' + cronograma.slice(0, 8)],
    );
    await sql.query(
      `INSERT INTO cronograma.cronogramas_usuario (id_usuario, id_cronograma, fecha_inicio_usuario)
       VALUES ($1, $2, now() + interval '3 days')`,
      [id, cronograma],
    );
    const entrada = await registrar(id);

    await expect(consolidar.execute()).resolves.toEqual([
      expect.objectContaining({ id_entrada: entrada, resultado: 'EXITOSA' }),
    ]);

    expect((await m05(id)).copia).toEqual([
      expect.objectContaining({ id_entrada: entrada }),
    ]);
  });

  it('sin consentimiento vigente no copia nada y lo registra', async () => {
    await limpiarPendientes();
    const id = await usuario();
    await registrar(id);
    await sql.query(
      `UPDATE usuario.usuarios SET consentimiento_aceptado = false
        WHERE id_usuario = $1`,
      [id],
    );

    await expect(consolidar.execute()).resolves.toEqual([
      expect.objectContaining({
        resultado: 'OMITIDA',
        motivo: 'SIN_CONSENTIMIENTO',
      }),
    ]);

    expect(await m05(id)).toEqual({
      copia: [],
      alertas: [],
      cola: [],
      bitacora: [
        {
          estado: 'EXITOSO',
          detalle: { resultado: 'OMITIDA', motivo: 'SIN_CONSENTIMIENTO' },
        },
      ],
    });
    expect(await pendientes(id)).toEqual([]);
  });

  it('un fallo no deja nada a medias y cuenta el intento', async () => {
    await limpiarPendientes();
    const id = await usuario();
    await registrar(id);
    // Falla al final de la transacción: la copia y la alerta deben revertirse.
    await sql.query(`
      CREATE FUNCTION public.rf54_fallo() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'fallo de prueba'; END $$;
      CREATE TRIGGER rf54_fallo BEFORE DELETE
        ON seguimiento.consolidaciones_diario_pendientes
        FOR EACH ROW EXECUTE FUNCTION public.rf54_fallo();
    `);
    try {
      await expect(consolidar.execute()).resolves.toEqual([
        expect.objectContaining({ resultado: 'FALLIDA' }),
      ]);
    } finally {
      await sql.query('DROP FUNCTION public.rf54_fallo() CASCADE');
    }

    expect(await m05(id)).toEqual({
      copia: [],
      alertas: [],
      cola: [],
      bitacora: [],
    });
    expect(await pendientes(id)).toEqual([
      expect.objectContaining({ intentos: 1, disponible: false }),
    ]);
  });
});
