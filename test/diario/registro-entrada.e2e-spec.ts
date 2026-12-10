import { instalarFiltroGlobalDeBrisa } from '../support/excepciones-http';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { Client } from 'pg';
import request from 'supertest';
import { DiarioRegistroModule } from '../../src/modules/diario/diario-registro.module';

const url = process.env.DIARIO_REGISTRO_TEST_DATABASE_URL;
const conPostgres = url ? describe : describe.skip;
const cookieName = 'brisa_diario_registro_test';
const base = '/diario';
const entradaValida = {
  contenido_texto: 'Hoy escribí sobre lo que sentí.',
  codigo_estado: 'ANSIOSO',
  nivel_deseo_consumo: 3,
  deseo_no_seguro: false,
  id_sugerencia: null,
};
const consentimientoNoVigente = {
  status: 403,
  codigo: 'DIARIO_CONSENTIMIENTO_NO_VIGENTE',
  mensaje: 'Debe aceptar el consentimiento informado para usar el diario.',
};
const sugerenciaInvalida = {
  status: 409,
  codigo: 'DIARIO_SUGERENCIA_INVALIDA',
  mensaje: 'La sugerencia no existe, no fue aceptada o ya tiene una entrada.',
};
type Sesion = { id: string; cookie: string; csrf: string };
type Registro = { id_entrada: string; fecha_hora_registro: string };
type Persistida = {
  id_usuario: string;
  version_catalogo_estado: number;
  nivel_deseo_consumo: number | null;
  deseo_no_seguro: boolean;
  fecha_hora_registro: Date;
  contenido_texto: string;
  conteo_palabras: number;
};

jest.setTimeout(60_000);

conPostgres('Registro de Diario en PostgreSQL y HTTP', () => {
  let sql: Client;
  let app: INestApplication;
  let consentimiento: string;
  let estudiante: Sesion;
  const variables = ['DATABASE_URL', 'SESSION_COOKIE_NAME'];
  const originales = variables.map((variable) => process.env[variable]);

  beforeAll(async () => {
    if (!url) throw new Error('Falta la conexión de pruebas.');
    const destino = new URL(url);
    if (
      destino.hostname !== '127.0.0.1' ||
      !/^\/brisa_diario_registro(?:_final)?$/u.test(destino.pathname)
    ) {
      throw new Error(
        'La integración requiere la base local desechable de registro de Diario.',
      );
    }
    process.env.DATABASE_URL = url;
    process.env.SESSION_COOKIE_NAME = cookieName;
    sql = new Client({ connectionString: url });
    await sql.connect();
    const documento = await sql.query<{ id_consentimiento: string }>(
      `
      INSERT INTO usuario.consentimientos (version_consentimiento, url_contenido, titulo, vigente)
      VALUES ($1, 'https://example.test/diario', 'Consentimiento de prueba', true)
      RETURNING id_consentimiento
    `,
      ['reg-' + randomUUID().slice(0, 8)],
    );
    consentimiento = documento.rows[0].id_consentimiento;
    estudiante = await crearSesion();

    const modulo = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot({ global: true }),
        DiarioRegistroModule,
      ],
    }).compile();
    app = modulo.createNestApplication();
    instalarFiltroGlobalDeBrisa(app);
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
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

  async function crearSesion(
    rol: 'ESTUDIANTE' | 'ADMINISTRATIVO' = 'ESTUDIANTE',
  ): Promise<Sesion> {
    const id = randomUUID();
    await sql.query(
      `
      INSERT INTO usuario.usuarios
        (id_usuario, correo_electronico, contrasena_hash, rol, estado_registro,
         consentimiento_aceptado, registro_consumo_aceptado, id_consentimiento)
      VALUES ($1, $2, $3, $4, 'REGISTRO_COMPLETO', true, true, $5)
    `,
      [id, id + '@example.test', randomUUID(), rol, consentimiento],
    );
    const token = randomBytes(32).toString('hex');
    const csrf = randomBytes(32).toString('hex');
    const hash = (valor: string) =>
      createHash('sha256').update(valor).digest('hex');
    await sql.query(
      `
      INSERT INTO usuario.sesiones (id_usuario, alcance_sesion, token_hash, csrf_token_hash)
      VALUES ($1, 'COMPLETA', $2, $3)
    `,
      [id, hash(token), hash(csrf)],
    );
    return { id, cookie: `${cookieName}=${token}`, csrf };
  }

  function cliente() {
    return request(app.getHttpServer() as Server);
  }

  function guardar(cuerpo: object, sesion = estudiante) {
    return cliente()
      .post(base + '/entradas')
      .set('Cookie', sesion.cookie)
      .set('X-CSRF-Token', sesion.csrf)
      .send(cuerpo);
  }

  function consultar(ruta: string, sesion = estudiante) {
    return cliente()
      .get(base + ruta)
      .set('Cookie', sesion.cookie);
  }

  async function persistida(id: string) {
    const { rows } = await sql.query<Persistida>(
      `
      SELECT e.id_usuario, e.version_catalogo_estado, e.nivel_deseo_consumo, e.deseo_no_seguro,
             e.fecha_hora_registro, c.contenido_texto, c.conteo_palabras
      FROM diario.entradas e JOIN diario.entradas_contenido c USING (id_entrada)
      WHERE e.id_entrada = $1
    `,
      [id],
    );
    return rows[0];
  }

  async function cantidades(id: string) {
    const { rows } = await sql.query<{ entradas: number; eventos: number }>(
      `
      SELECT (SELECT count(*)::int FROM diario.entradas WHERE id_usuario = $1) AS entradas,
             (SELECT count(*)::int FROM diario.eventos_entrada WHERE id_usuario = $1) AS eventos
    `,
      [id],
    );
    return rows[0];
  }

  async function prepararBanco() {
    const {
      rows: [{ version }],
    } = await sql.query<{ version: number }>(`
      INSERT INTO diario.versiones_catalogo (tipo_catalogo, version, descripcion_cambio, referencia_validacion)
      SELECT 'BANCO_PALABRAS', COALESCE(max(version), 0) + 1, 'Banco sintético', 'FIXTURE-REGISTRO'
      FROM diario.versiones_catalogo WHERE tipo_catalogo = 'BANCO_PALABRAS'
      RETURNING version
    `);
    await sql.query(
      `
      INSERT INTO diario.banco_palabras (version_banco, categoria, palabra)
      SELECT $1, c.categoria, 'palabra ' || chr(96 + serie.n)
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
  }

  async function generarSugerencia(sesion: Sesion) {
    const { rows } = await sql.query<{
      id_sugerencia: string;
      palabras: { palabra: string }[];
    }>(
      `
      SELECT id_sugerencia, palabras FROM diario.generar_sugerencia($1, 'CONSUMO_REPORTADO', $2)
    `,
      [sesion.id, randomUUID()],
    );
    return rows[0];
  }

  it('lee la configuración de BD y valida usando el límite configurado', async () => {
    const configuracion = {
      limite_palabras: 100,
      tamano_pagina: 20,
      tamano_pagina_maximo: 100,
      max_guias_visualizar: 3,
      nube_max_seleccion: 3,
    };
    await consultar('/configuracion').expect(200, configuracion);
    await sql.query(
      "UPDATE diario.parametros SET valor_entero = 2 WHERE clave = 'limite_palabras'",
    );
    try {
      await consultar('/configuracion').expect(200, {
        ...configuracion,
        limite_palabras: 2,
      });
      const respuesta = await guardar({
        ...entradaValida,
        contenido_texto: 'uno dos tres',
      }).expect(400);
      expect(respuesta.body).toMatchObject({
        detalle: { palabras: 3, limite: 2 },
      });
    } finally {
      await sql.query(
        "UPDATE diario.parametros SET valor_entero = 100 WHERE clave = 'limite_palabras'",
      );
    }
  });

  it('lee los estados vigentes en orden y utiliza una nueva versión después de publicarla', async () => {
    const {
      rows: [{ version: anterior }],
    } = await sql.query<{ version: number }>(`
      SELECT version FROM diario.versiones_catalogo WHERE tipo_catalogo = 'ESTADO_EMOCIONAL' AND vigente
    `);
    const inicial = await consultar('/catalogos/estados-emocionales').expect(
      200,
    );
    expect(inicial.body).toMatchObject({ version: anterior });
    const {
      rows: [{ version }],
    } = await sql.query<{ version: number }>(`
      INSERT INTO diario.versiones_catalogo (tipo_catalogo, version, descripcion_cambio, referencia_validacion)
      SELECT 'ESTADO_EMOCIONAL', max(version) + 1, 'Catálogo sintético', 'FIXTURE-REGISTRO'
      FROM diario.versiones_catalogo WHERE tipo_catalogo = 'ESTADO_EMOCIONAL'
      RETURNING version
    `);
    await sql.query(
      `
      INSERT INTO diario.catalogo_estado_emocional (version_catalogo, codigo_estado, etiqueta, orden)
      VALUES ($1,'NEUTRO','Neutro',1), ($1,'NO_SEGURO','No estoy seguro',2)
    `,
      [version],
    );
    await sql.query(
      "SELECT diario.activar_version_catalogo('ESTADO_EMOCIONAL', $1)",
      [version],
    );
    try {
      await consultar('/catalogos/estados-emocionales').expect(200, {
        version,
        items: [
          { codigo_estado: 'NEUTRO', etiqueta: 'Neutro', orden: 1 },
          { codigo_estado: 'NO_SEGURO', etiqueta: 'No estoy seguro', orden: 2 },
        ],
      });
      const inactivo = await guardar(entradaValida).expect(400);
      expect(inactivo.body).toMatchObject({
        codigo: 'DIARIO_ESTADO_EMOCIONAL_INVALIDO',
      });
      const respuesta = await guardar({
        ...entradaValida,
        codigo_estado: 'NEUTRO',
      }).expect(201);
      expect(
        (await persistida((respuesta.body as Registro).id_entrada))
          .version_catalogo_estado,
      ).toBe(version);
    } finally {
      await sql.query(
        "SELECT diario.activar_version_catalogo('ESTADO_EMOCIONAL', $1)",
        [anterior],
      );
    }
  });

  it('guarda con el usuario de sesión y fecha UTC de servidor solo después de confirmar', async () => {
    const antes = Date.now();
    const respuesta = await guardar(entradaValida).expect(201);
    const registro = respuesta.body as Registro;
    expect(Object.keys(registro).sort()).toEqual([
      'fecha_hora_registro',
      'id_entrada',
    ]);
    expect(registro.id_entrada).toMatch(/^[a-f0-9-]{36}$/u);
    expect(registro.fecha_hora_registro).toMatch(/Z$/u);
    const fecha = Date.parse(registro.fecha_hora_registro);
    expect(fecha).toBeGreaterThanOrEqual(antes - 1000);
    expect(fecha).toBeLessThanOrEqual(Date.now() + 1000);
    expect(await persistida(registro.id_entrada)).toMatchObject({
      id_usuario: estudiante.id,
      nivel_deseo_consumo: 3,
      deseo_no_seguro: false,
      fecha_hora_registro: new Date(registro.fecha_hora_registro),
      contenido_texto: entradaValida.contenido_texto,
    });
    const { rows } = await sql.query<{ payload: Record<string, unknown> }>(
      'SELECT payload FROM diario.eventos_entrada WHERE id_entrada = $1',
      [registro.id_entrada],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].payload).toMatchObject({
      id_entrada: registro.id_entrada,
      id_usuario: estudiante.id,
    });
    expect(rows[0].payload).not.toHaveProperty('contenido_texto');
  });

  it('rechaza sin divulgar fecha si PostgreSQL revierte la escritura al confirmar', async () => {
    const sesion = await crearSesion();
    await sql.query(`
      CREATE FUNCTION public.rf40_rechazar_commit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'Fallo de commit de prueba';
      END $$;
      CREATE CONSTRAINT TRIGGER rf40_fallo_commit AFTER INSERT ON diario.entradas
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.rf40_rechazar_commit();
    `);
    try {
      const falla = await guardar(entradaValida, sesion).expect(503);
      expect(falla.body).not.toHaveProperty('fecha_hora_registro');
      expect(await cantidades(sesion.id)).toEqual({ entradas: 0, eventos: 0 });
    } finally {
      await sql.query(`
        DROP TRIGGER rf40_fallo_commit ON diario.entradas;
        DROP FUNCTION public.rf40_rechazar_commit();
      `);
    }
  });

  it('admite No estoy seguro sin número y rechaza combinaciones o valores inválidos', async () => {
    const respuesta = await guardar({
      ...entradaValida,
      deseo_no_seguro: true,
      nivel_deseo_consumo: null,
    }).expect(201);
    expect(
      await persistida((respuesta.body as Registro).id_entrada),
    ).toMatchObject({
      nivel_deseo_consumo: null,
      deseo_no_seguro: true,
    });
    for (const datos of [
      { nivel_deseo_consumo: 3, deseo_no_seguro: true },
      { nivel_deseo_consumo: null, deseo_no_seguro: false },
      { nivel_deseo_consumo: 6 },
      { nivel_deseo_consumo: 1.5 },
      { nivel_deseo_consumo: '3' },
      { deseo_no_seguro: 'false' },
    ]) {
      const rechazo = await guardar({ ...entradaValida, ...datos }).expect(400);
      expect(rechazo.body).toMatchObject({ codigo: 'DIARIO_DESEO_INVALIDO' });
    }
  });

  it('cuenta palabras Unicode normalizadas y audita discrepancias sin guardar el texto en bitácora', async () => {
    const sesion = await crearSesion();
    const texto = 'nin\u0303o cantó d’accord dejarlo-todo 3 ☀️\n' + "d'accord";
    const normalizado = texto.normalize('NFC');
    const conteoVivo = normalizado.match(
      /[\p{L}\p{Nd}]+(?:['’-][\p{L}\p{Nd}]+)*/gu,
    )?.length;
    expect(conteoVivo).toBe(6);
    const creada = await guardar(
      {
        ...entradaValida,
        contenido_texto: texto,
        conteo_cliente_palabras: 5,
      },
      sesion,
    ).expect(201);
    const id = (creada.body as Registro).id_entrada;
    expect(await persistida(id)).toMatchObject({
      contenido_texto: normalizado,
      conteo_palabras: conteoVivo,
    });
    const { rows } = await sql.query<{
      id_entrada: string | null;
      detalle: Record<string, unknown>;
    }>(
      `
      SELECT id_entrada, detalle FROM diario.auditoria_entradas
      WHERE id_usuario = $1 AND tipo_evento = 'DISCREPANCIA_CONTEO'
    `,
      [sesion.id],
    );
    expect(rows).toEqual([
      {
        id_entrada: id,
        detalle: { conteo_cliente_palabras: 5, conteo_servidor_palabras: 6 },
      },
    ]);
  });

  it('acepta cien palabras y rechaza textos vacíos, sin palabras o de más de cien', async () => {
    const sesion = await crearSesion();
    await guardar(
      {
        ...entradaValida,
        contenido_texto: Array(100).fill('palabra').join(' '),
      },
      sesion,
    ).expect(201);
    const fuera = await guardar(
      {
        ...entradaValida,
        contenido_texto: Array(101).fill('palabra').join(' '),
        conteo_cliente_palabras: 100,
      },
      sesion,
    ).expect(400, {
      status: 400,
      codigo: 'DIARIO_TEXTO_FUERA_DE_LIMITE',
      mensaje: 'La entrada supera el máximo de palabras.',
      detalle: { palabras: 101, limite: 100 },
    });
    expect(fuera.body).not.toHaveProperty('id_entrada');
    for (const texto of ['', ' \n ⚡️ ...']) {
      await guardar(
        { ...entradaValida, contenido_texto: texto },
        sesion,
      ).expect(400, {
        status: 400,
        codigo: 'DIARIO_TEXTO_FUERA_DE_LIMITE',
        mensaje: 'La entrada debe contener al menos una palabra.',
        detalle: { palabras: 0, limite: 100 },
      });
    }
    const { rows } = await sql.query<{
      id_entrada: string | null;
      detalle: Record<string, unknown>;
    }>(
      `
      SELECT id_entrada, detalle FROM diario.auditoria_entradas
      WHERE id_usuario = $1 AND tipo_evento = 'DISCREPANCIA_CONTEO'
    `,
      [sesion.id],
    );
    expect(rows).toEqual([
      {
        id_entrada: null,
        detalle: {
          conteo_cliente_palabras: 100,
          conteo_servidor_palabras: 101,
        },
      },
    ]);
    expect(await cantidades(sesion.id)).toEqual({ entradas: 1, eventos: 1 });
  });

  it('rechaza fechas e identidades del body, protege sesión y CSRF y omite rutas de mutación', async () => {
    const sesion = await crearSesion();
    const admin = await crearSesion('ADMINISTRATIVO');
    for (const datos of [
      { fecha_hora_registro: '2000-01-01T00:00:00Z' },
      { timestamp_servidor: '2000-01-01T00:00:00Z' },
      { id_usuario: estudiante.id },
    ]) {
      await guardar({ ...entradaValida, ...datos }, sesion).expect(400);
    }
    await guardar(entradaValida, admin).expect(403);
    await cliente()
      .post(base + '/entradas')
      .send(entradaValida)
      .expect(401);
    await cliente()
      .post(base + '/entradas')
      .set('Cookie', sesion.cookie)
      .send(entradaValida)
      .expect(403);
    const ruta = base + '/entradas/' + randomUUID();
    await cliente().patch(ruta).set('Cookie', sesion.cookie).expect(404);
    await cliente().delete(ruta).set('Cookie', sesion.cookie).expect(404);
    expect(await cantidades(sesion.id)).toEqual({ entradas: 0, eventos: 0 });
  });

  it('responde 403 con consentimiento revocado y 503 si falta el catálogo de estados', async () => {
    const revocada = await crearSesion();
    await sql.query(
      'UPDATE usuario.usuarios SET consentimiento_aceptado = false WHERE id_usuario = $1',
      [revocada.id],
    );
    await consultar('/configuracion', revocada).expect(
      403,
      consentimientoNoVigente,
    );
    await consultar('/catalogos/estados-emocionales', revocada).expect(
      403,
      consentimientoNoVigente,
    );
    await guardar(entradaValida, revocada).expect(403, consentimientoNoVigente);
    expect(await cantidades(revocada.id)).toEqual({ entradas: 0, eventos: 0 });

    const {
      rows: [{ version }],
    } = await sql.query<{ version: number }>(`
      UPDATE diario.versiones_catalogo SET vigente = false
      WHERE tipo_catalogo = 'ESTADO_EMOCIONAL' AND vigente RETURNING version
    `);
    try {
      const error = {
        status: 503,
        codigo: 'DIARIO_CATALOGO_NO_VIGENTE',
        mensaje: 'El catálogo de estados emocionales no está disponible.',
      };
      await consultar('/catalogos/estados-emocionales').expect(503, error);
      await guardar(entradaValida).expect(503, error);
    } finally {
      await sql.query(
        "SELECT diario.activar_version_catalogo('ESTADO_EMOCIONAL', $1)",
        [version],
      );
    }
  });

  it('vincula una sugerencia propia aceptada una sola vez y revierte los demás intentos', async () => {
    const sesion = await crearSesion();
    const otra = await crearSesion();
    await prepararBanco();
    const ajena = await generarSugerencia(otra);
    const primera = await generarSugerencia(sesion);
    await guardar(
      { ...entradaValida, id_sugerencia: primera.id_sugerencia },
      sesion,
    ).expect(409, sugerenciaInvalida);
    const vigente = await generarSugerencia(sesion);
    for (const id of [
      ajena.id_sugerencia,
      primera.id_sugerencia,
      randomUUID(),
    ]) {
      await guardar({ ...entradaValida, id_sugerencia: id }, sesion).expect(
        409,
        sugerenciaInvalida,
      );
    }
    expect(await cantidades(sesion.id)).toEqual({ entradas: 0, eventos: 0 });
    await sql.query(
      "SELECT * FROM diario.responder_sugerencia($1, $2, 'ACEPTADA', ARRAY[$3]::text[])",
      [sesion.id, vigente.id_sugerencia, vigente.palabras[0].palabra],
    );
    const cuerpo = { ...entradaValida, id_sugerencia: vigente.id_sugerencia };
    const resultados = await Promise.all([
      guardar(cuerpo, sesion),
      guardar(cuerpo, sesion),
    ]);
    expect(resultados.map((resultado) => resultado.status).sort()).toEqual([
      201, 409,
    ]);
    const exito = resultados.find((resultado) => resultado.status === 201);
    const { rows } = await sql.query<{ id_entrada_resultante: string }>(
      `
      SELECT id_entrada_resultante FROM diario.sugerencias_registro WHERE id_sugerencia = $1
    `,
      [vigente.id_sugerencia],
    );
    expect(rows[0].id_entrada_resultante).toBe(
      (exito?.body as Registro).id_entrada,
    );
    expect(await cantidades(sesion.id)).toEqual({ entradas: 1, eventos: 1 });
  });

  it('permite al rol dev_backend registrar mediante la función y mantiene la validación SQL de deseo', async () => {
    const sesion = await crearSesion();
    await sql.query('BEGIN; SET LOCAL ROLE dev_backend');
    try {
      const registro = await sql.query<{ id_entrada: string }>(
        `
        SELECT id_entrada FROM diario.registrar_entrada($1, 'Texto de prueba', 'NEUTRO', 3::smallint, false, NULL, 3)
      `,
        [sesion.id],
      );
      expect(registro.rows[0].id_entrada).toBeDefined();
      await expect(
        sql.query(
          `
        SELECT id_entrada FROM diario.registrar_entrada($1, 'Texto de prueba', 'NEUTRO', 6::smallint, false, NULL, NULL)
      `,
          [sesion.id],
        ),
      ).rejects.toMatchObject({ code: '23514' });
    } finally {
      await sql.query('ROLLBACK');
    }
  });
});
