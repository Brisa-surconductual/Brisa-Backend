import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import request from 'supertest';
import { DiarioMetricasModule } from '../diario-metricas.module';
import type { DatosDiarioSeguimiento } from '../domain/repositories/datos-diario-seguimiento.repository';

const url = process.env.DIARIO_SEGUIMIENTO_TEST_DATABASE_URL;
const conPostgres = url ? describe : describe.skip;
const claveSeguim = randomBytes(32).toString('hex');
const claveChat = randomBytes(32).toString('hex');

jest.setTimeout(60_000);

conPostgres('RF-51 HTTP y PostgreSQL', () => {
  let sql: Client;
  let app: INestApplication;
  let consentimiento: string;
  let idModulo: string;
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
      destino.pathname !== '/brisa_diario_rf51'
    ) {
      throw new Error('La integración requiere PostgreSQL local de RF-51.');
    }
    const conexionApp = new URL(url);
    conexionApp.searchParams.set(
      'options',
      '-c role=dev_backend -c timezone=UTC',
    );
    process.env.DATABASE_URL = conexionApp.toString();
    process.env.INTERNAL_MODULE_API_KEY_HASH_SEGUIM = createHash('sha256')
      .update(claveSeguim)
      .digest('hex');
    process.env.INTERNAL_MODULE_API_KEY_HASH_CHAT = createHash('sha256')
      .update(claveChat)
      .digest('hex');

    sql = new Client({ connectionString: url });
    await sql.connect();
    const modulos = await sql.query<{
      id_modulo: string;
      codigo_modulo: string;
    }>(`
      INSERT INTO cronograma.modulos_sistema (codigo_modulo, nombre_modulo, activo)
      VALUES ('SEGUIM', 'Seguimiento', true), ('CHAT', 'Chat', true)
      ON CONFLICT (codigo_modulo) DO UPDATE SET activo = true
      RETURNING id_modulo, codigo_modulo
    `);
    const moduloSeguimiento = modulos.rows.find(
      (fila) => fila.codigo_modulo === 'SEGUIM',
    );
    if (!moduloSeguimiento) throw new Error('Falta el módulo de Seguimiento.');
    idModulo = moduloSeguimiento.id_modulo;
    const documento = await sql.query<{ id_consentimiento: string }>(
      `
      INSERT INTO usuario.consentimientos (version_consentimiento, url_contenido, titulo)
      VALUES ($1, 'https://example.test/rf51', 'Consentimiento de prueba') RETURNING id_consentimiento
    `,
      ['rf51-' + randomUUID().slice(0, 8)],
    );
    consentimiento = documento.rows[0].id_consentimiento;

    const modulo = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot({ global: true }),
        DiarioMetricasModule,
      ],
    }).compile();
    app = modulo.createNestApplication();
    await app.init();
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
      `
      INSERT INTO usuario.usuarios
        (id_usuario, correo_electronico, contrasena_hash, estado_registro,
         consentimiento_aceptado, registro_consumo_aceptado, id_consentimiento, fecha_registro)
      VALUES ($1, $2, $3, 'REGISTRO_COMPLETO', true, true, $4, '2026-11-03T05:00:00Z')
    `,
      [id, id + '@example.test', randomUUID(), consentimiento],
    );
    return id;
  }

  async function entrada(
    id: string,
    fecha: string,
    nivel: number | null,
  ): Promise<string> {
    await sql.query('BEGIN');
    try {
      await sql.query(
        'ALTER TABLE diario.entradas DISABLE TRIGGER trg_entrada_antes_insert',
      );
      const fila = await sql.query<{ id_entrada: string }>(
        `
        WITH nueva AS (
          INSERT INTO diario.entradas
            (id_usuario, codigo_estado, version_catalogo_estado, nivel_deseo_consumo, deseo_no_seguro, fecha_hora_registro)
          VALUES ($1, 'NEUTRO', 1, $2::smallint, $2::smallint IS NULL, $3)
          RETURNING id_entrada
        )
        INSERT INTO diario.entradas_contenido (id_entrada, contenido_texto)
        SELECT id_entrada, 'Texto sintético que debe permanecer en Diario' FROM nueva
        RETURNING id_entrada
      `,
        [id, nivel, fecha],
      );
      await sql.query('SET CONSTRAINTS ALL IMMEDIATE');
      await sql.query(
        'ALTER TABLE diario.entradas ENABLE TRIGGER trg_entrada_antes_insert',
      );
      await sql.query('COMMIT');
      return fila.rows[0].id_entrada;
    } catch (error) {
      await sql.query('ROLLBACK');
      throw error;
    }
  }

  function get(
    id: string,
    query = '?fecha_inicio=2026-11-26&fecha_fin=2026-11-28',
  ) {
    return request(app.getHttpServer() as Server).get(
      `/internal/diario/usuarios/${id}/seguimiento${query}`,
    );
  }

  function consultar(id: string, query?: string) {
    return get(id, query)
      .set('X-Module-Code', 'SEGUIM')
      .set('Authorization', `Bearer ${claveSeguim}`);
  }

  it('devuelve entradas ordenadas y aisladas, con huecos y deseo no seguro, sin texto', async () => {
    const id = await usuario();
    const otro = await usuario();
    const reciente = await entrada(id, '2026-11-28T00:10:00-05:00', null);
    const anterior = await entrada(id, '2026-11-27T23:30:00-05:00', 3);
    const ajena = await entrada(otro, '2026-11-26T08:30:00-05:00', 4);
    const respuesta = await consultar(id).expect(200);
    const datos = respuesta.body as DatosDiarioSeguimiento;

    expect(respuesta.headers['cache-control']).toBe('no-store');
    expect(datos).toEqual({
      version: 'M02_DIARIO_v1.0',
      entradas: [
        {
          id_entrada: anterior,
          codigo_estado: 'NEUTRO',
          nivel_deseo_consumo: 3,
          deseo_no_seguro: false,
          fecha_hora_registro: '2026-11-28T04:30:00.000Z',
        },
        {
          id_entrada: reciente,
          codigo_estado: 'NEUTRO',
          nivel_deseo_consumo: null,
          deseo_no_seguro: true,
          fecha_hora_registro: '2026-11-28T05:10:00.000Z',
        },
      ],
      indice_actividad_binaria: [
        { fecha: '2026-11-26', actividad: 0 },
        { fecha: '2026-11-27', actividad: 1 },
        { fecha: '2026-11-28', actividad: 1 },
      ],
      metricas: {
        total_dias_activos: 0,
        racha_activa: 0,
        racha_maxima_historica: 0,
        marca_temporal_calculo: null,
        calculo_completo: false,
      },
      metricas_semanales: [],
      metricas_vigentes: false,
      entradas_sin_reflejo_en_metricas: 2,
    });
    const json = JSON.stringify(datos);
    expect(json).not.toContain('contenido_texto');
    expect(json).not.toContain('Texto sintético');
    expect(json).not.toContain(ajena);
    const auditoria = await sql.query<{ detalle: Record<string, unknown> }>(
      `
      SELECT detalle FROM diario.auditoria_entradas
      WHERE id_usuario = $1 AND tipo_evento = 'EXPOSICION_SEGUIMIENTO'
    `,
      [id],
    );
    expect(auditoria.rows[0].detalle).toMatchObject({
      id_modulo_solicitante: idModulo,
      resultado: 'EXITOSA',
      periodo_solicitado: {
        fecha_inicio: '2026-11-26',
        fecha_fin: '2026-11-28',
      },
      categorias_retornadas: ['DATOS_ESTRUCTURADOS', 'METRICAS_ACTIVIDAD'],
      numero_entradas_retornadas: 2,
    });
  });

  it('entrega la fotografía calculada y reporta entradas posteriores al cálculo sin recalcular', async () => {
    const id = await usuario();
    await entrada(id, '2026-11-27T15:30:00-05:00', 2);
    const marca = '2026-11-28T00:00:00.000Z';
    await sql.query('SELECT diario.refrescar_metricas_actividad($1, $2)', [
      id,
      marca,
    ]);
    const vigente = await consultar(id).expect(200);
    expect(vigente.body).toMatchObject({
      metricas_vigentes: true,
      entradas_sin_reflejo_en_metricas: 0,
      metricas: { marca_temporal_calculo: marca, total_dias_activos: 1 },
    });

    await entrada(id, '2026-11-29T10:00:00-05:00', 4);
    const pendiente = await consultar(id).expect(200);
    expect(pendiente.body).toMatchObject({
      entradas: [expect.objectContaining({ nivel_deseo_consumo: 2 })],
      metricas_vigentes: false,
      entradas_sin_reflejo_en_metricas: 1,
      metricas: { marca_temporal_calculo: marca, total_dias_activos: 1 },
    });
  });

  it('deniega y audita la revocación aunque haya entradas previas', async () => {
    const id = await usuario();
    await entrada(id, '2026-11-27T20:00:00-05:00', 3);
    await sql.query(
      'UPDATE usuario.usuarios SET consentimiento_aceptado = false WHERE id_usuario = $1',
      [id],
    );
    await consultar(id).expect(403, {
      status: 403,
      codigo: 'DIARIO_CONSENTIMIENTO_NO_VIGENTE',
      mensaje: 'El participante no tiene consentimiento vigente.',
    });
    const auditoria = await sql.query<{ detalle: Record<string, unknown> }>(
      `
      SELECT detalle FROM diario.auditoria_entradas
      WHERE id_usuario = $1 AND tipo_evento = 'EXPOSICION_SEGUIMIENTO'
    `,
      [id],
    );
    expect(auditoria.rows[0].detalle).toMatchObject({
      resultado: 'DENEGADA',
      motivo: 'DIARIO_CONSENTIMIENTO_NO_VIGENTE',
    });
    await consultar(randomUUID()).expect(403);
  });

  it('requiere credencial válida de SEGUIM y parámetros para un único usuario', async () => {
    const id = await usuario();
    await get(id).expect(403);
    await get(id)
      .set('X-Module-Code', 'SEGUIM')
      .set('Authorization', `Bearer ${claveChat}`)
      .expect(403);
    await get(id)
      .set('X-Module-Code', 'CHAT')
      .set('Authorization', `Bearer ${claveChat}`)
      .expect(403, {
        status: 403,
        codigo: 'MODULO_NO_AUTORIZADO',
        mensaje: 'El módulo no está autorizado para consultar el diario.',
      });
    await consultar(id, '?id_usuario=' + randomUUID()).expect(400);
    await consultar(id, '?fecha_inicio=2026-11-30&fecha_fin=2026-11-29').expect(
      400,
    );
    await consultar(id, '?fecha_inicio=2026-02-30').expect(400);
    await consultar(
      id,
      '?fecha_inicio=2026-11-28&fecha_inicio=2026-11-28',
    ).expect(400);
    await consultar(id + ',' + randomUUID()).expect(400);
  });

  async function asignarPrograma(id: string, inicio: string): Promise<string> {
    const programa = randomUUID();
    const unidad = randomUUID();
    await sql.query('BEGIN');
    try {
      // Se prepara una plantilla sintética sin contenidos para ejercitar la lectura y el calendario.
      await sql.query('SET LOCAL session_replication_role=replica');
      await sql.query(
        "INSERT INTO cronograma.cronogramas(id_cronograma,nombre_cronograma,estado,fecha_activacion) VALUES ($1,'Programa RF-51','ACTIVO',now())",
        [programa],
      );
      await sql.query(
        `INSERT INTO cronograma.unidades_temporales
          (id_unidad_temporal,id_cronograma,nombre_unidad,orden_unidad,fecha_inicio,fecha_fin)
        VALUES ($1,$2,'Semana 1',1,'2026-11-23','2026-11-30')`,
        [unidad, programa],
      );
      await sql.query(
        `INSERT INTO cronograma.cronogramas_usuario (id_usuario,id_cronograma,fecha_inicio_usuario)
        VALUES ($1,$2,$3)`,
        [id, programa, inicio],
      );
      await sql.query('COMMIT');
      return unidad;
    } catch (error) {
      await sql.query('ROLLBACK');
      throw error;
    }
  }

  it('usa el inicio del cronograma y lo informa al ajustar periodos solicitados', async () => {
    const id = await usuario();
    await asignarPrograma(id, '2026-11-27T05:00:00Z');
    const respuesta = await consultar(id).expect(200);
    expect(respuesta.body).toMatchObject({
      periodo_ajustado: true,
      periodo_inicio_efectivo: '2026-11-27',
      entradas: [],
      indice_actividad_binaria: [
        { fecha: '2026-11-27', actividad: 0 },
        { fecha: '2026-11-28', actividad: 0 },
      ],
      entradas_sin_reflejo_en_metricas: 0,
    });
    const porDefecto = await consultar(id, '?fecha_fin=2026-11-28').expect(200);
    expect(
      (porDefecto.body as DatosDiarioSeguimiento).indice_actividad_binaria,
    ).toEqual(
      (respuesta.body as DatosDiarioSeguimiento).indice_actividad_binaria,
    );
  });

  it('exhibe las métricas semanales de RF-50 que coinciden con el periodo', async () => {
    const id = await usuario();
    const unidad = await asignarPrograma(id, '2026-11-23T05:00:00Z');

    await entrada(id, '2026-11-27T17:00:00-05:00', 2);
    const marca = '2026-11-28T20:00:00.000Z';
    await sql.query(`SELECT diario.recalcular_metricas($1,$2::jsonb,$3)`, [
      id,
      JSON.stringify([
        {
          id_unidad_temporal: unidad,
          fecha_inicio_efectiva: '2026-11-23',
          fecha_fin_efectiva: '2026-11-29',
        },
      ]),
      marca,
    ]);
    const respuesta = await consultar(id).expect(200);
    expect(
      (respuesta.body as DatosDiarioSeguimiento).metricas_semanales,
    ).toEqual([
      {
        id_unidad_temporal: unidad,
        fecha_inicio_efectiva: '2026-11-23',
        fecha_fin_efectiva: '2026-11-29',
        dias_unidad: 7,
        frecuencia_uso_semanal: 1,
        porcentaje_cumplimiento_minimo: 100,
        porcentaje_cumplimiento_optimo: 14.3,
        marca_temporal_calculo: marca,
      },
    ]);
    const fuera = await consultar(
      id,
      '?fecha_inicio=2026-11-30&fecha_fin=2026-11-30',
    ).expect(200);
    expect((fuera.body as DatosDiarioSeguimiento).metricas_semanales).toEqual(
      [],
    );
  });

  it('mantiene las entradas cuando las métricas fallan y registra la lectura parcial', async () => {
    const id = await usuario();
    await entrada(id, '2026-11-28T14:00:00-05:00', 1);
    await sql.query(
      'ALTER FUNCTION diario.estado_vigencia_metricas(uuid) RENAME TO rf51_vigencia_fixture',
    );
    try {
      const resultado = await consultar(id).expect(200);
      expect(resultado.body).toMatchObject({
        entradas: [expect.objectContaining({ nivel_deseo_consumo: 1 })],
        metricas: null,
        metricas_semanales: [],
        metricas_vigentes: false,
        entradas_sin_reflejo_en_metricas: null,
      });
      const auditoria = await sql.query<{ resultado: string }>(
        `
        SELECT detalle->>'resultado' AS resultado FROM diario.auditoria_entradas WHERE id_usuario = $1
      `,
        [id],
      );
      expect(auditoria.rows[0].resultado).toBe('PARCIAL');
    } finally {
      await sql.query(
        'ALTER FUNCTION diario.rf51_vigencia_fixture(uuid) RENAME TO estado_vigencia_metricas',
      );
    }
  });

  it('responde 503 y audita el fallo cuando no puede recuperar entradas', async () => {
    const id = await usuario();
    await sql.query(
      'ALTER FUNCTION diario.datos_para_seguimiento(uuid, date, date) RENAME TO rf51_datos_fixture',
    );
    try {
      await consultar(id).expect(503, {
        status: 503,
        codigo: 'DIARIO_SEGUIMIENTO_NO_DISPONIBLE',
        mensaje: 'Los datos del diario no están disponibles temporalmente.',
      });
      const auditoria = await sql.query<{ resultado: string }>(
        `
        SELECT detalle->>'resultado' AS resultado FROM diario.auditoria_entradas WHERE id_usuario = $1
      `,
        [id],
      );
      expect(auditoria.rows[0].resultado).toBe('FALLIDA');
    } finally {
      await sql.query(
        'ALTER FUNCTION diario.rf51_datos_fixture(uuid, date, date) RENAME TO datos_para_seguimiento',
      );
    }
  });
});
