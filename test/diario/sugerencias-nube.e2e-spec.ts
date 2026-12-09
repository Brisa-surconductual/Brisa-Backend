import { instalarFiltroGlobalDeBrisa } from '../support/excepciones-http';
import { createHash, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { Client } from 'pg';
import request from 'supertest';
import { PrismaService } from '../../prisma/prisma.service';
import { DiarioSugerenciasModule } from '../../src/modules/diario/diario-sugerencias.module';
import type { NubeSugeridaDiario } from '../../src/modules/diario/domain/results/sugerencia-diario';

const url = process.env.DIARIO_NUBE_TEST_DATABASE_URL;
const conPostgres = url ? describe : describe.skip;
const ruta = '/diario/sugerencias/evaluar';
const nombreCookie = 'brisa_diario_nube_test';
type Sesion = {
  usuario: string;
  cookie: string;
  csrf: string;
  actividad: Date;
};
const hash = (valor: string) =>
  createHash('sha256').update(valor).digest('hex');

jest.setTimeout(60_000);

conPostgres('Nube de palabras por HTTP con dev_backend', () => {
  let sql: Client;
  let app: INestApplication;
  let consentimiento: string;
  const variables = ['DATABASE_URL', 'SESSION_COOKIE_NAME'];
  const originales = variables.map((variable) => process.env[variable]);

  beforeAll(async () => {
    if (!url) throw new Error('Falta la conexión de pruebas.');
    const destino = new URL(url);
    if (
      destino.hostname !== '127.0.0.1' ||
      !/^\/brisa_diario_nube_fix(?:_final)?$/u.test(destino.pathname)
    ) {
      throw new Error(
        'La prueba requiere una base local desechable para RF-49.',
      );
    }
    sql = new Client({ connectionString: url });
    await sql.connect();
    destino.username = 'dev_backend';
    destino.password = '';
    process.env.DATABASE_URL = destino.toString();
    process.env.SESSION_COOKIE_NAME = nombreCookie;
    const documento = await sql.query<{ id_consentimiento: string }>(
      `
      INSERT INTO usuario.consentimientos (version_consentimiento, url_contenido, titulo, vigente)
      VALUES ($1, 'https://example.test/consentimiento', 'Prueba de Nube', true)
      RETURNING id_consentimiento
    `,
      ['nube-' + randomUUID().slice(0, 8)],
    );
    consentimiento = documento.rows[0].id_consentimiento;
    const banco = await sql.query<{ version: number }>(`
      INSERT INTO diario.versiones_catalogo (tipo_catalogo, version, descripcion_cambio, referencia_validacion)
      SELECT 'BANCO_PALABRAS', COALESCE(max(version), 0) + 1, 'Nube de prueba', 'FIXTURE-RF49'
      FROM diario.versiones_catalogo WHERE tipo_catalogo = 'BANCO_PALABRAS'
      RETURNING version
    `);
    const version = banco.rows[0].version;
    await sql.query(
      `
      INSERT INTO diario.banco_palabras (version_banco, categoria, palabra, peso)
      SELECT $1, categoria, 'palabra ' || chr(96 + n),
             CASE WHEN n <= 5 THEN n ELSE NULL END
      FROM unnest(enum_range(NULL::diario.categoria_palabra_enum)) AS c(categoria)
      CROSS JOIN generate_series(1, 8) AS serie(n)
    `,
      [version],
    );
    await sql.query('SELECT diario.cargar_mapeo_por_defecto($1)', [version]);
    await sql.query(
      "SELECT diario.activar_version_catalogo('BANCO_PALABRAS', $1)",
      [version],
    );

    const modulo = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot({ global: true }),
        DiarioSugerenciasModule,
      ],
    }).compile();
    app = modulo.createNestApplication();
    instalarFiltroGlobalDeBrisa(app);
    app.use(cookieParser());
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await sql?.end();
    variables.forEach((variable, i) => {
      const valor = originales[i];
      if (valor === undefined) delete process.env[variable];
      else process.env[variable] = valor;
    });
  });

  async function crearSesion(): Promise<Sesion> {
    const usuario = randomUUID();
    const token = randomUUID();
    const csrf = randomUUID();
    await sql.query(
      `
      INSERT INTO usuario.usuarios
        (id_usuario, correo_electronico, contrasena_hash, rol, estado_registro,
         consentimiento_aceptado, registro_consumo_aceptado, id_consentimiento)
      VALUES ($1, $2, $3, 'ESTUDIANTE', 'REGISTRO_COMPLETO', true, true, $4)
    `,
      [usuario, usuario + '@example.test', randomUUID(), consentimiento],
    );
    const sesion = await sql.query<{ fecha_ultima_interaccion: Date }>(
      `
      INSERT INTO usuario.sesiones (id_usuario, alcance_sesion, token_hash, csrf_token_hash, fecha_ultima_interaccion)
      VALUES ($1, 'COMPLETA', $2, $3, now() - interval '2 minutes')
      RETURNING fecha_ultima_interaccion
    `,
      [usuario, hash(token), hash(csrf)],
    );
    return {
      usuario,
      cookie: `${nombreCookie}=${token}`,
      csrf,
      actividad: sesion.rows[0].fecha_ultima_interaccion,
    };
  }

  function evaluar(sesion: Sesion, origen: string) {
    return request(app.getHttpServer() as Server)
      .post(ruta)
      .set('Cookie', sesion.cookie)
      .set('X-CSRF-Token', sesion.csrf)
      .send({ origen });
  }

  async function asignarCronograma(sesion: Sesion, dias: number) {
    const cronograma = randomUUID();
    const unidad = randomUUID();
    await sql.query(
      `
      INSERT INTO cronograma.cronogramas (id_cronograma, nombre_cronograma) VALUES ($1, $2)
    `,
      [cronograma, cronograma],
    );
    await sql.query(
      `
      INSERT INTO cronograma.unidades_temporales
        (id_unidad_temporal, id_cronograma, nombre_unidad, orden_unidad, fecha_inicio, fecha_fin)
      VALUES (gen_random_uuid(), $1, 'Inicio', 1, '2026-01-01', '2026-01-07'),
             ($2, $1, 'Segunda', 2, '2026-01-08', '2026-01-14')
    `,
      [cronograma, unidad],
    );
    await sql.query(
      "UPDATE cronograma.cronogramas SET estado = 'ACTIVO', fecha_activacion = now() WHERE id_cronograma = $1",
      [cronograma],
    );
    await sql.query(
      `
      INSERT INTO cronograma.cronogramas_usuario (id_usuario, id_cronograma, fecha_inicio_usuario)
      VALUES ($1, $2, now() - make_interval(days => $3))
    `,
      [sesion.usuario, cronograma, dias],
    );
    return unidad;
  }

  async function prepararConversacion(usuario: string) {
    const flujo = randomUUID();
    const nodo = randomUUID();
    const id = randomUUID();
    await sql.query(
      `
      INSERT INTO chat.flujo_conversacion (id_flujo, nombre, modalidad, creado_por, version, estado)
      VALUES ($1, $2, 'GRUPAL', $3, 1, 'BORRADOR')
    `,
      [flujo, flujo, usuario],
    );
    await sql.query(
      "INSERT INTO chat.tipo_nodo (nombre) VALUES ('PREGUNTA') ON CONFLICT (nombre) DO NOTHING",
    );
    await sql.query(
      `
      INSERT INTO chat.nodos (id_nodo, id_flujo, id_tipo_nodo, contenido, creado_por, es_nodo_inicial)
      SELECT $1, $2, id_tipo_nodo, '{"texto":"Pregunta de prueba"}', $3, true
      FROM chat.tipo_nodo WHERE nombre = 'PREGUNTA'
    `,
      [nodo, flujo, usuario],
    );
    await sql.query(
      `
      INSERT INTO chat.sesiones (id_sesion, id_usuario, id_flujo_conversacional, version_arbol_utilizada,
                                 modalidad_activa, id_nodo_actual)
      VALUES ($1, $2, $3, 1, 'GRUPAL', $4)
    `,
      [id, usuario, flujo, nodo],
    );
    return { id, nodo, usuario };
  }

  async function etiquetar(
    chat: Awaited<ReturnType<typeof prepararConversacion>>,
    codigo: string,
    valor: number,
    secuencia: number,
  ) {
    const id = randomUUID();
    await sql.query(
      `
      INSERT INTO chat.interacciones (id_interaccion, id_sesion, id_nodo, secuencia)
      VALUES ($1, $2, $3, $4)
    `,
      [id, chat.id, chat.nodo, secuencia],
    );
    await sql.query(
      `
      INSERT INTO chat.variables_etiquetadas (id_interaccion, id_sesion, id_usuario, id_nodo, id_variable,
        codigo_variable, valor, elementos, modalidad, estado_etiquetado, version_taxonomia, secuencia, timestamp_interaccion)
      SELECT $1, $2, $3, $4, id_variable, codigo, to_jsonb($5::integer), '[{"valor":1}]',
        'GRUPAL', 'PENDIENTE_PERFIL', '1.0', $7, now() - interval '2 days'
      FROM chat.taxonomia_variables WHERE codigo = $6
    `,
      [id, chat.id, chat.usuario, chat.nodo, valor, codigo, secuencia],
    );
    return id;
  }

  it('autentica con dev_backend y reabre sin renovar la actividad', async () => {
    const prisma = app.get(PrismaService);
    const [identidad] = await prisma.$queryRaw<
      { rol: string }[]
    >`SELECT current_user AS rol`;
    expect(identidad.rol).toBe('dev_backend');
    const sesion = await crearSesion();
    await asignarCronograma(sesion, 3);
    await evaluar(sesion, 'LOGIN')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({ evento_activacion: 'INACTIVIDAD_3_DIAS' });
      });
    await evaluar(sesion, 'REAPERTURA').expect(200);
    const actividad = await sql.query<{ fecha_ultima_interaccion: Date }>(
      'SELECT fecha_ultima_interaccion FROM usuario.sesiones WHERE id_usuario = $1',
      [sesion.usuario],
    );
    expect(actividad.rows[0].fecha_ultima_interaccion).toEqual(
      sesion.actividad,
    );
  });

  it('detecta la segunda unidad del cronograma cuando se evalúa con el rol de aplicación', async () => {
    const sesion = await crearSesion();
    const unidad = await asignarCronograma(sesion, 8);
    await evaluar(sesion, 'CRONOGRAMA')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          evento_activacion: 'NUEVA_UNIDAD_TEMPORAL',
        });
      });
    const ocurrencia = await sql.query<{ clave_ocurrencia: string }>(
      'SELECT clave_ocurrencia FROM diario.sugerencias_registro WHERE id_usuario = $1',
      [sesion.usuario],
    );
    expect(ocurrencia.rows[0].clave_ocurrencia).toBe(unidad);
  });

  it('lee la finalización desde el outbox de Chat con el rol de aplicación', async () => {
    const sesion = await crearSesion();
    const chat = await prepararConversacion(sesion.usuario);
    await sql.query(
      `
      INSERT INTO chat.eventos_seguimiento (id_sesion, id_usuario, modalidad, origen_evento, "timestamp")
      VALUES ($1, $2, 'GRUPAL', 'CIERRE_SESION', now())
    `,
      [chat.id, sesion.usuario],
    );
    await evaluar(sesion, 'CHAT')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({ evento_activacion: 'SESION_COMPLETADA' });
      });
  });

  it('usa consumo positivo del titular, conserva pesos y deduplica el reenvío', async () => {
    const sesion = await crearSesion();
    const chat = await prepararConversacion(sesion.usuario);
    await etiquetar(chat, 'FRECUENCIA_VAPEO', 0, 1);
    await etiquetar(chat, 'NIVEL_CRAVING', 5, 2);
    await evaluar(sesion, 'CHAT').expect(204, '');
    const consumo = await etiquetar(chat, 'FRECUENCIA_VAPEO', 2, 3);
    const primera = await evaluar(sesion, 'CHAT').expect(200);
    await evaluar(sesion, 'CHAT').expect(200, primera.body);
    await evaluar(await crearSesion(), 'CHAT').expect(204, '');
    const nube = primera.body as NubeSugeridaDiario;
    expect(nube.evento_activacion).toBe('CONSUMO_REPORTADO');
    expect(nube.categoria).toBe('MANEJO_RECAIDAS_AUTOCOMPASION');
    expect(nube.palabras).toEqual(
      nube.palabras_detalle.map(({ palabra }) => palabra),
    );
    expect(nube.palabras_detalle).toContainEqual({
      palabra: 'palabra a',
      peso: 1,
    });
    expect(nube.palabras_detalle).toContainEqual({
      palabra: 'palabra e',
      peso: 5,
    });
    expect(nube.palabras_detalle).toContainEqual({
      palabra: 'palabra h',
      peso: null,
    });
    const ocurrencia = await sql.query<{ clave_ocurrencia: string }>(
      'SELECT clave_ocurrencia FROM diario.sugerencias_registro WHERE id_usuario = $1',
      [sesion.usuario],
    );
    expect(ocurrencia.rows.map((fila) => fila.clave_ocurrencia)).toEqual([
      consumo,
    ]);
  });

  it('conserva la nube pendiente cuando el banco no cubre un evento prioritario', async () => {
    const sesion = await crearSesion();
    await asignarCronograma(sesion, 3);
    const pendiente = await evaluar(sesion, 'LOGIN').expect(200);
    const chat = await prepararConversacion(sesion.usuario);
    await etiquetar(chat, 'FRECUENCIA_VAPEO', 1, 1);
    await sql.query(
      "UPDATE diario.parametros SET valor_entero = 9 WHERE clave = 'nube_min_palabras'",
    );
    try {
      await evaluar(sesion, 'REAPERTURA').expect(200, pendiente.body);
      const sinPendiente = await crearSesion();
      await asignarCronograma(sinPendiente, 3);
      await evaluar(sinPendiente, 'LOGIN').expect(204, '');
      await sql.query(
        'UPDATE usuario.consentimientos SET vigente = false WHERE id_consentimiento = $1',
        [consentimiento],
      );
      await evaluar(sesion, 'REAPERTURA').expect(204, '');
    } finally {
      await sql.query(
        'UPDATE usuario.consentimientos SET vigente = true WHERE id_consentimiento = $1',
        [consentimiento],
      );
      await sql.query(
        "UPDATE diario.parametros SET valor_entero = 8 WHERE clave = 'nube_min_palabras'",
      );
    }
  });
});
