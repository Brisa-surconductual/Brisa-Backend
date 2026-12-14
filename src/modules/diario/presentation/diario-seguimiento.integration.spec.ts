import { instalarFiltroGlobalDeBrisa } from '../../../../test/support/excepciones-http';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import request from 'supertest';
import { DiarioModule } from '../diario.module';
import type { DatosDiarioSeguimiento } from '../domain/results/datos-diario-seguimiento';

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
      !/^\/brisa_diario_rf51(?:_rf50)?$/u.test(destino.pathname)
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
      imports: [EventEmitterModule.forRoot({ global: true }), DiarioModule],
    }).compile();
    app = modulo.createNestApplication();
    instalarFiltroGlobalDeBrisa(app);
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
    query = '?periodo_inicio=2026-11-26&periodo_fin=2026-11-28',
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

  async function auditorias(id: string) {
    const filas = await sql.query<{ detalle: Record<string, unknown> }>(
      `
      SELECT detalle FROM diario.auditoria_entradas
      WHERE id_usuario = $1 AND tipo_evento = 'EXPOSICION_SEGUIMIENTO'
      ORDER BY id_auditoria
    `,
      [id],
    );
    return filas.rows.map((fila) => fila.detalle);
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
      id_usuario: id,
      periodo: {
        inicio_efectivo: '2026-11-26',
        fin_efectivo: '2026-11-28',
        ajustado: false,
      },
      marca_temporal_exposicion: expect.any(String) as string,
      integridad: { modulo_origen: 'M-02', version: 'M02_DIARIO_v1.0' },
      categorias_retornadas: ['DATOS_ESTRUCTURADOS', 'METRICAS_ACTIVIDAD'],
      datos_estructurados: {
        datos_disponibles: true,
        total_entradas_retornadas: 2,
        entradas: [
          {
            id_entrada: anterior,
            estado_emocional: 'NEUTRO',
            version_catalogo_estado: 1,
            nivel_deseo_consumo: 3,
            deseo_no_seguro: false,
            fecha_hora_registro: '2026-11-28T04:30:00.000Z',
          },
          {
            id_entrada: reciente,
            estado_emocional: 'NEUTRO',
            version_catalogo_estado: 1,
            nivel_deseo_consumo: null,
            deseo_no_seguro: true,
            fecha_hora_registro: '2026-11-28T05:10:00.000Z',
          },
        ],
      },
      metricas_actividad: {
        estado: 'SIN_CALCULO_PREVIO',
        datos_disponibles: false,
        mensaje: expect.any(String) as string,
        metricas_vigentes: false,
        entradas_sin_reflejo_en_metricas: 2,
        marca_temporal_calculo: null,
        calculo_completo: false,
        total_dias_activos: 0,
        racha_activa: 0,
        racha_maxima_historica: 0,
        unidad_temporal_referencia: null,
        metricas_semanales: [],
        indice_actividad_binaria: [
          { fecha: '2026-11-26', actividad: 0 },
          { fecha: '2026-11-27', actividad: 1 },
          { fecha: '2026-11-28', actividad: 1 },
        ],
      },
    });
    const json = JSON.stringify(datos);
    expect(json).not.toContain('contenido_texto');
    expect(json).not.toContain('Texto sintético');
    expect(json).not.toContain(ajena);
    const [detalle] = await auditorias(id);
    expect(detalle).toMatchObject({
      id_modulo_solicitante: idModulo,
      resultado: 'EXITOSA',
      periodo_solicitado: {
        periodo_inicio: '2026-11-26',
        periodo_fin: '2026-11-28',
      },
      categorias_solicitadas: ['DATOS_ESTRUCTURADOS', 'METRICAS_ACTIVIDAD'],
      categorias_retornadas: ['DATOS_ESTRUCTURADOS', 'METRICAS_ACTIVIDAD'],
      numero_entradas_retornadas: 2,
      marca_temporal_exposicion: datos.marca_temporal_exposicion,
    });
  });

  it('entrega solo la categoría pedida', async () => {
    const id = await usuario();
    await entrada(id, '2026-11-27T15:30:00-05:00', 2);
    const soloDatos = await consultar(
      id,
      '?periodo_inicio=2026-11-26&periodo_fin=2026-11-28&categorias_solicitadas=DATOS_ESTRUCTURADOS',
    ).expect(200);
    expect(soloDatos.body).toHaveProperty('datos_estructurados');
    expect(soloDatos.body).not.toHaveProperty('metricas_actividad');
    const soloMetricas = await consultar(
      id,
      '?periodo_inicio=2026-11-26&periodo_fin=2026-11-28&categorias_solicitadas=METRICAS_ACTIVIDAD',
    ).expect(200);
    expect(soloMetricas.body).not.toHaveProperty('datos_estructurados');
    expect(soloMetricas.body).toHaveProperty('metricas_actividad');
  });

  it('entrega la fotografía calculada y reporta entradas posteriores al cálculo sin recalcular', async () => {
    const id = await usuario();
    await entrada(id, '2026-11-27T15:30:00-05:00', 2);
    const {
      rows: [{ corte }],
    } = await sql.query<{ corte: Date }>(
      "SELECT clock_timestamp() - interval '1 second' AS corte",
    );
    const marca = corte.toISOString();
    await sql.query('SELECT diario.refrescar_metricas_actividad($1, $2)', [
      id,
      marca,
    ]);
    const vigente = await consultar(id).expect(200);
    expect(vigente.body).toMatchObject({
      metricas_actividad: {
        estado: 'CALCULADAS',
        datos_disponibles: true,
        metricas_vigentes: true,
        entradas_sin_reflejo_en_metricas: 0,
        marca_temporal_calculo: marca,
        total_dias_activos: 1,
      },
    });

    const {
      rows: [{ confirmada }],
    } = await sql.query<{ confirmada: Date }>(
      'SELECT clock_timestamp() AS confirmada',
    );
    await entrada(id, confirmada.toISOString(), 4);
    const pendiente = await consultar(id).expect(200);
    expect(pendiente.body).toMatchObject({
      datos_estructurados: {
        entradas: [expect.objectContaining({ nivel_deseo_consumo: 2 })],
      },
      metricas_actividad: {
        metricas_vigentes: false,
        entradas_sin_reflejo_en_metricas: 1,
        marca_temporal_calculo: marca,
        total_dias_activos: 1,
      },
    });
  });

  it('señala una métrica del día anterior de Bogotá aunque no haya entradas pendientes', async () => {
    const id = await usuario();
    await entrada(id, '2026-11-27T15:30:00-05:00', 2);
    const {
      rows: [{ corte }],
    } = await sql.query<{ corte: Date }>(`
      SELECT (date_trunc('day', clock_timestamp() AT TIME ZONE 'America/Bogota')
        AT TIME ZONE 'America/Bogota') - interval '1 second' AS corte
    `);
    await sql.query('SELECT diario.refrescar_metricas_actividad($1, $2)', [
      id,
      corte,
    ]);

    const respuesta = await consultar(id).expect(200);
    expect(respuesta.body).toMatchObject({
      metricas_actividad: {
        metricas_vigentes: false,
        entradas_sin_reflejo_en_metricas: 0,
        marca_temporal_calculo: corte.toISOString(),
      },
    });
  });

  /** Instante relativo a la medianoche de hoy en Colombia. */
  async function haceDias(dias: number, hora: string): Promise<string> {
    const {
      rows: [{ instante }],
    } = await sql.query<{ instante: Date }>(
      `SELECT (date_trunc('day', clock_timestamp() AT TIME ZONE 'America/Bogota')
         - make_interval(days => $1::int) + $2::interval) AT TIME ZONE 'America/Bogota' AS instante`,
      [dias, hora],
    );
    return instante.toISOString();
  }

  async function calculos(id: string): Promise<number> {
    const {
      rows: [{ total }],
    } = await sql.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM diario.auditoria_entradas
       WHERE id_usuario = $1 AND tipo_evento = 'CALCULO_METRICAS_ACTIVIDAD'`,
      [id],
    );
    return total;
  }

  /** Cinco días seguidos hasta ayer, con las métricas calculadas ayer. */
  async function rachaHastaAyer(): Promise<{ id: string; marca: string }> {
    const id = await usuario();
    for (const dias of [5, 4, 3, 2]) {
      await entrada(id, await haceDias(dias, '12:00'), 2);
    }
    await entrada(id, await haceDias(1, '23:59'), 2);
    const marca = await haceDias(0, '-1 second');
    await sql.query('SELECT diario.refrescar_metricas_actividad($1, $2)', [
      id,
      marca,
    ]);
    return { id, marca };
  }

  it('devuelve racha activa 0 sin entradas hoy, conservando la máxima y sin recalcular', async () => {
    const { id, marca } = await rachaHastaAyer();
    const antes = await calculos(id);

    const respuesta = await consultar(id).expect(200);

    expect(respuesta.body).toMatchObject({
      metricas_actividad: {
        racha_activa: 0,
        racha_maxima_historica: 5,
        total_dias_activos: 5,
        metricas_vigentes: false,
        marca_temporal_calculo: marca,
      },
    });
    expect(await calculos(id)).toBe(antes);
  });

  it('avisa de la entrada de hoy sin procesar y entrega racha 6 tras el cálculo', async () => {
    const { id } = await rachaHastaAyer();
    await entrada(id, await haceDias(0, '0 seconds'), 2);

    const pendiente = await consultar(id).expect(200);
    expect(pendiente.body).toMatchObject({
      metricas_actividad: {
        racha_activa: 5,
        metricas_vigentes: false,
        entradas_sin_reflejo_en_metricas: 1,
      },
    });

    await sql.query(
      'SELECT diario.refrescar_metricas_actividad($1, clock_timestamp())',
      [id],
    );
    const calculada = await consultar(id).expect(200);
    expect(calculada.body).toMatchObject({
      metricas_actividad: {
        racha_activa: 6,
        racha_maxima_historica: 6,
        metricas_vigentes: true,
        entradas_sin_reflejo_en_metricas: 0,
      },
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
      mensaje:
        'Los datos del usuario no pueden ser expuestos. El consentimiento de tratamiento de datos no se encuentra vigente.',
    });
    expect((await auditorias(id))[0]).toMatchObject({
      resultado: 'DENEGADA',
      motivo: 'DIARIO_CONSENTIMIENTO_NO_VIGENTE',
    });
    const inexistente = randomUUID();
    await consultar(inexistente).expect(404);
    expect((await auditorias(inexistente))[0]).toMatchObject({
      resultado: 'DENEGADA',
      motivo: 'DIARIO_USUARIO_NO_ENCONTRADO',
    });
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
    const invertido = await consultar(
      id,
      '?periodo_inicio=2026-11-30&periodo_fin=2026-11-29',
    ).expect(400);
    expect(invertido.body).toMatchObject({ codigo: 'DIARIO_PERIODO_INVALIDO' });
    await consultar(id, '?periodo_inicio=2026-02-30').expect(400);
    await consultar(
      id,
      '?periodo_inicio=2026-11-28&periodo_inicio=2026-11-28',
    ).expect(400);
    await consultar(id, '?categorias_solicitadas=TEXTO').expect(400);
    await consultar(id, '?unidad_temporal_referencia=' + randomUUID()).expect(
      400,
      {
        status: 400,
        codigo: 'DIARIO_UNIDAD_TEMPORAL_INVALIDA',
        mensaje:
          'La unidad temporal de referencia no pertenece al cronograma del usuario.',
      },
    );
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
        VALUES ($1,$2,'Semana 1',1,'2026-11-23','2026-11-29')`,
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
    const datos = respuesta.body as DatosDiarioSeguimiento;
    expect(datos).toMatchObject({
      periodo: {
        inicio_efectivo: '2026-11-27',
        fin_efectivo: '2026-11-28',
        ajustado: true,
      },
      datos_estructurados: {
        datos_disponibles: false,
        total_entradas_retornadas: 0,
        entradas: [],
      },
      metricas_actividad: {
        entradas_sin_reflejo_en_metricas: 0,
        indice_actividad_binaria: [
          { fecha: '2026-11-27', actividad: 0 },
          { fecha: '2026-11-28', actividad: 0 },
        ],
      },
    });
    const porDefecto = await consultar(id, '?periodo_fin=2026-11-28').expect(
      200,
    );
    expect(
      (porDefecto.body as DatosDiarioSeguimiento).metricas_actividad
        ?.indice_actividad_binaria,
    ).toEqual(datos.metricas_actividad?.indice_actividad_binaria);
  });

  it('expone la unidad de referencia y las métricas semanales de RF-50 del periodo', async () => {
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
    const semana = {
      id_unidad_temporal: unidad,
      fecha_inicio_efectiva: '2026-11-23',
      fecha_fin_efectiva: '2026-11-29',
      dias_unidad: 7,
      frecuencia_uso_semanal: 1,
      porcentaje_cumplimiento_minimo: 100,
      porcentaje_cumplimiento_optimo: 14.3,
      marca_temporal_calculo: marca,
    };
    const respuesta = await consultar(
      id,
      `?periodo_inicio=2026-11-26&periodo_fin=2026-11-28&unidad_temporal_referencia=${unidad}`,
    ).expect(200);
    const metricas = (respuesta.body as DatosDiarioSeguimiento)
      .metricas_actividad;
    expect(metricas?.metricas_semanales).toEqual([semana]);
    expect(metricas?.unidad_temporal_referencia).toEqual({
      ...semana,
      calculada: true,
    });
    const fuera = await consultar(
      id,
      '?periodo_inicio=2026-11-30&periodo_fin=2026-11-30',
    ).expect(200);
    expect(
      (fuera.body as DatosDiarioSeguimiento).metricas_actividad
        ?.metricas_semanales,
    ).toEqual([]);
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
        datos_estructurados: {
          entradas: [expect.objectContaining({ nivel_deseo_consumo: 1 })],
        },
        metricas_actividad: {
          estado: 'NO_DISPONIBLES',
          datos_disponibles: false,
          mensaje:
            'Las métricas de actividad del diario no están disponibles temporalmente. Los datos estructurados por entrada están disponibles.',
          total_dias_activos: null,
          metricas_semanales: [],
          metricas_vigentes: false,
          entradas_sin_reflejo_en_metricas: null,
        },
      });
      expect((await auditorias(id))[0]).toMatchObject({ resultado: 'PARCIAL' });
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
        mensaje:
          'El repositorio de entradas del diario no está disponible temporalmente. Reintente la consulta en unos momentos.',
      });
      expect((await auditorias(id))[0]).toMatchObject({ resultado: 'FALLIDA' });
    } finally {
      await sql.query(
        'ALTER FUNCTION diario.rf51_datos_fixture(uuid, date, date) RENAME TO datos_para_seguimiento',
      );
    }
  });
});
