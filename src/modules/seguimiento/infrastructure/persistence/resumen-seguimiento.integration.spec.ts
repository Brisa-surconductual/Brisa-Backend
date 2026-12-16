import { randomUUID } from 'node:crypto';
import { Test, type TestingModule } from '@nestjs/testing';
import { Client } from 'pg';
import { PrismaModule } from '../../../../../prisma/prisma.module';
import { ResumenSeguimientoRepository } from '../../application/ports/resumen-seguimiento.repository';
import { PrismaResumenSeguimientoRepository } from './prisma-resumen-seguimiento.repository';

// RF-73 y RF-81: lectura del resumen contra PostgreSQL, con el rol de la aplicación.
const url = process.env.SEGUIMIENTO_PROGRESO_TEST_DATABASE_URL;
const conPostgres = url ? describe : describe.skip;

jest.setTimeout(60_000);

conPostgres('Resumen «Mi progreso» con PostgreSQL', () => {
  let sql: Client;
  let app: TestingModule;
  let repositorio: ResumenSeguimientoRepository;
  let consentimiento: string;
  let unidades: string[];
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
         VALUES ($1, 'https://example.test/rf73', 'Consentimiento de prueba')
         RETURNING id_consentimiento`,
        ['rf73-' + randomUUID().slice(0, 8)],
      )
    ).rows[0].id_consentimiento;
    const cronograma = (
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
      unidades.push(rows[0].id);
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
        {
          provide: ResumenSeguimientoRepository,
          useClass: PrismaResumenSeguimientoRepository,
        },
      ],
    }).compile();
    await app.init();
    repositorio = app.get(ResumenSeguimientoRepository);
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

  async function tendencia(
    id: string,
    unidad: string,
    valor: string,
    tipo: 'PROVISIONAL' | 'DEFINITIVO',
  ): Promise<void> {
    await sql.query(
      `INSERT INTO seguimiento.tendencias_consumo
         (id_usuario, id_unidad_temporal, tendencia, causa, tipo_valor, version_regla,
          parametros_usados, referencia_datos_fuente, timestamp_calculo)
       VALUES ($1, $2, $3::seguimiento.tendencia_enum,
               CASE WHEN $3 = 'NO_CALCULADA' THEN 'DATOS_INSUFICIENTES'::seguimiento.causa_no_calculada_enum END,
               $4::seguimiento.tipo_valor_enum, seguimiento.fn_regla_vigente('TENDENCIA_CONSUMO'), '{}', '{}', now())`,
      [id, unidad, valor, tipo],
    );
  }

  async function adherencia(
    id: string,
    unidad: string,
    indice: number,
    tipo: 'PROVISIONAL' | 'DEFINITIVO',
  ): Promise<void> {
    await sql.query(
      `INSERT INTO seguimiento.adherencia_global
         (id_usuario, id_unidad_temporal, indice, componente_chat, componente_diario,
          causa_gamificacion, causa_notificaciones, pesos_efectivos, tipo_valor, version_regla,
          parametros_usados, referencia_datos_fuente, timestamp_calculo)
       VALUES ($1, $2, $3, $3, $3, 'MODULO_DESACTIVADO', 'MODULO_DESACTIVADO', '{}',
               $4::seguimiento.tipo_valor_enum, seguimiento.fn_regla_vigente('ADHERENCIA_GLOBAL'), '{}', '{}', now())`,
      [id, unidad, indice, tipo],
    );
  }

  async function emocional(
    id: string,
    unidad: string,
    predominante: string[],
  ): Promise<void> {
    await sql.query(
      `INSERT INTO seguimiento.distribuciones_emocionales
         (id_usuario, periodo_agrupacion, periodo_referencia, distribucion, estado_predominante,
          total_entradas, version_regla, parametros_usados, referencia_datos_fuente, timestamp_calculo)
       VALUES ($1, 'POR_UNIDAD_CRONOGRAMA', $2, '[]', $3::text[], 1,
               seguimiento.fn_regla_vigente('DISTRIBUCION_EMOCIONAL'), '{}', '{}', now())`,
      [id, unidad, predominante],
    );
  }

  it('devuelve el dato de la unidad más reciente, con etiquetas del catálogo y sin código crudo', async () => {
    const id = await estudiante();
    await tendencia(id, unidades[0], 'INCREMENTO', 'DEFINITIVO');
    await tendencia(id, unidades[1], 'REDUCCION', 'PROVISIONAL');
    await adherencia(id, unidades[0], 40, 'DEFINITIVO');
    await adherencia(id, unidades[1], 72.5, 'PROVISIONAL');
    await emocional(id, unidades[0], ['TRISTE']);
    // Un código sin etiqueta en el catálogo se omite, no se muestra crudo.
    await emocional(id, unidades[1], [
      'ANSIOSO',
      'NO_EXISTE_EN_CATALOGO',
      'MOTIVADO',
    ]);
    await sql.query(
      `INSERT INTO seguimiento.estado_indicadores (id_usuario, indicador, estado, fecha_ultimo_calculo_exitoso)
       VALUES ($1, 'TENDENCIA_CONSUMO', 'ACTUALIZADO', '2026-12-10T10:00:00Z'),
              ($1, 'ADHERENCIA_GLOBAL', 'DESACTUALIZADO', '2026-12-09T10:00:00Z')`,
      [id],
    );

    const r = await repositorio.leer(id);

    expect(r.tendencia).toEqual({
      valor: 'REDUCCION',
      tipo_valor: 'PROVISIONAL',
    });
    expect(r.adherencia).toEqual({ indice: 72.5, tipo_valor: 'PROVISIONAL' });
    expect(r.emocional).toEqual([
      { codigo: 'ANSIOSO', etiqueta: 'Ansioso' },
      { codigo: 'MOTIVADO', etiqueta: 'Motivado' },
    ]);
    expect(r.estados.TENDENCIA_CONSUMO).toEqual({
      estado: 'ACTUALIZADO',
      fecha_ultimo_calculo: new Date('2026-12-10T10:00:00Z'),
    });
    expect(r.estados.ADHERENCIA_GLOBAL?.estado).toBe('DESACTUALIZADO');
    expect(r.estados.NIVEL_PROGRESO).toBeUndefined();
  });

  it('un usuario no ve los datos de otro (RF-81)', async () => {
    const a = await estudiante();
    const b = await estudiante();
    await tendencia(a, unidades[1], 'REDUCCION', 'DEFINITIVO');
    await adherencia(a, unidades[1], 90, 'DEFINITIVO');
    await emocional(a, unidades[1], ['MOTIVADO']);
    await tendencia(b, unidades[0], 'INCREMENTO', 'PROVISIONAL');

    const lecturaB = await repositorio.leer(b);

    expect(lecturaB.tendencia).toEqual({
      valor: 'INCREMENTO',
      tipo_valor: 'PROVISIONAL',
    });
    expect(lecturaB.adherencia).toBeNull();
    expect(lecturaB.emocional).toEqual([]);
    expect((await repositorio.leer(a)).adherencia?.indice).toBe(90);
  });

  it('un usuario sin datos recibe una lectura vacía', async () => {
    const id = await estudiante();
    expect(await repositorio.leer(id)).toEqual({
      tendencia: null,
      adherencia: null,
      emocional: [],
      estados: {},
    });
  });

  it('una unidad reciente sin cálculo no oculta el último valor real', async () => {
    const id = await estudiante();
    await tendencia(id, unidades[1], 'REDUCCION', 'DEFINITIVO');
    await tendencia(id, unidades[2], 'NO_CALCULADA', 'PROVISIONAL');
    expect((await repositorio.leer(id)).tendencia).toEqual({
      valor: 'REDUCCION',
      tipo_valor: 'DEFINITIVO',
    });
  });

  it('con solo NO_CALCULADA no hay tendencia que informar', async () => {
    const id = await estudiante();
    await tendencia(id, unidades[2], 'NO_CALCULADA', 'PROVISIONAL');
    expect((await repositorio.leer(id)).tendencia).toBeNull();
  });
});
