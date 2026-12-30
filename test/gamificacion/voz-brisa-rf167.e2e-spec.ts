import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { SchedulerRegistry } from '@nestjs/schedule';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { Client } from 'pg';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { SessionTokenHasher } from '../../src/modules/usuarios/application/ports/session-token-hasher';
import { SessionCookieConfig } from '../../src/modules/usuarios/application/ports/session-cookie-config';

const url = process.env.BRISA_VOZ_TEST_DATABASE_URL;
const conBd = url ? describe : describe.skip;
const ruta = '/api/v1/m06/admin/textos';
const voz = '/api/v1/m06/textos/voz';
const usuarios = {
  diseno: 'ADMINISTRATIVO',
  admin: 'ADMINISTRATIVO',
  coordinador: 'COORDINADOR_PSI',
  estudiante: 'ESTUDIANTE',
};
type Cuenta = keyof typeof usuarios;
type Contexto = { situacion_voz: string; canal_texto: string; causa: string };
type Fila = {
  id_texto: string;
  estado_recurso: string;
  resultado_validacion_lenguaje: string;
  motivo: string;
  version_recurso: string;
  texto_brisa: string;
};
conBd('RF-167 y RF-169 · voz de Brisa con sesión y PostgreSQL', () => {
  jest.setTimeout(90_000);
  let app: INestApplication<Server>;
  let db: Client;
  const tokens = new Map<
    Cuenta,
    { cookie: string; csrf: string; id: string }
  >();
  const original = process.env.DATABASE_URL;
  beforeAll(async () => {
    const base = new URL(url!);
    if (
      base.hostname !== '127.0.0.1' ||
      !base.pathname.startsWith('/brisa_m06_')
    )
      throw new Error('La prueba requiere una base local exclusiva para M06.');
    db = new Client({ connectionString: url });
    await db.connect();
    process.env.DATABASE_URL =
      process.env.BRISA_VOZ_TEST_APP_DATABASE_URL ?? url;
    const modulo = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<INestApplication<Server>>();
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
    // El flujo de recursos no depende de los procesos periódicos de otros módulos.
    const scheduler = app.get(SchedulerRegistry);
    for (const nombre of scheduler.getCronJobs().keys())
      scheduler.deleteCronJob(nombre);
    for (const nombre of scheduler.getIntervals())
      scheduler.deleteInterval(nombre);
    for (const nombre of scheduler.getTimeouts())
      scheduler.deleteTimeout(nombre);
    const hasher = modulo.get(SessionTokenHasher);
    const cookie = modulo.get(SessionCookieConfig).obtenerNombreCookie();
    for (const cuenta of Object.keys(usuarios) as Cuenta[]) {
      const id = randomUUID();
      const token = randomUUID();
      const csrf = randomUUID();
      await db.query(
        "INSERT INTO usuario.usuarios(id_usuario, correo_electronico, contrasena_hash, rol, estado_registro) VALUES($1,$2,'fixture',$3,'REGISTRO_COMPLETO')",
        [id, id + '@example.test', usuarios[cuenta]],
      );
      await db.query(
        "INSERT INTO usuario.sesiones(id_usuario, token_hash, csrf_token_hash, alcance_sesion) VALUES($1,$2,$3,'COMPLETA')",
        [id, await hasher.hash(token), await hasher.hash(csrf)],
      );
      tokens.set(cuenta, { id, cookie: cookie + '=' + token, csrf });
    }
    await db.query(
      'INSERT INTO usuario.permiso_diseno_brisa(id_usuario) VALUES($1)',
      [tokens.get('diseno')!.id],
    );
  });

  afterAll(async () => {
    await app?.close();
    await db?.end();
    if (original === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = original;
  });

  const http = () => request(app.getHttpServer());
  const get = (cuenta: Cuenta, path: string) =>
    http().get(path).set('Cookie', tokens.get(cuenta)!.cookie);
  const post = (path: string, cuenta: Cuenta = 'diseno') =>
    http()
      .post(path)
      .set('Cookie', tokens.get(cuenta)!.cookie)
      .set('x-csrf-token', tokens.get(cuenta)!.csrf);
  const base = {
    situacion_voz: 'BIENVENIDA',
    tono: 'CALIDO',
    canal_texto: 'APP',
    texto_brisa: 'Hola, qué bueno verte por aquí',
  };
  const consultar = (situacion = 'BIENVENIDA', canal = 'APP') =>
    get(
      'estudiante',
      voz + '?situacion_voz=' + situacion + '&canal_texto=' + canal,
    );
  const crear = (datos: Partial<typeof base>, cuenta: Cuenta = 'admin') =>
    post(ruta, cuenta).send({ ...base, ...datos });

  it('limita la gestión a psicología y exige sesión, CSRF y campos del contrato', async () => {
    await http().post(ruta).send(base).expect(401);
    for (const cuenta of ['estudiante', 'diseno'] as const) {
      await crear({}, cuenta).expect(403);
      await get(cuenta, ruta).expect(403);
      await get(cuenta, ruta + '/alertas').expect(403);
    }
    await http()
      .post(ruta)
      .set('Cookie', tokens.get('admin')!.cookie)
      .send(base)
      .expect(403);
    await post(ruta, 'admin')
      .send({ ...base, id_usuario: randomUUID() })
      .expect(400);
    await crear({ texto_brisa: '   ' }).expect(400);
    await crear({ tono: 'OTRO' }).expect(400);
    await crear({ situacion_voz: 'DESCONOCIDA' }).expect(400);
    await crear({ canal_texto: 'OTRO' }).expect(400);
    await get(
      'diseno',
      voz + '?situacion_voz=BIENVENIDA&canal_texto=APP',
    ).expect(403);
  });

  it('genera una alerta por situación y canal, conserva el borrador y la resuelve al publicar', async () => {
    const respuestas = await Promise.all([
      consultar().expect(200),
      consultar().expect(200),
    ]);
    for (const respuesta of respuestas)
      expect(respuesta.body).toEqual({
        texto_brisa: 'Estoy aquí contigo.',
        tono: 'CALIDO',
        respaldo: true,
      });
    const alertas = (await get('coordinador', ruta + '/alertas').expect(200))
      .body as Contexto[];
    expect(alertas).toHaveLength(1);
    expect(alertas[0]).toMatchObject({
      situacion_voz: 'BIENVENIDA',
      canal_texto: 'APP',
      causa: 'SIN_TEXTO_PUBLICADO',
    });
    const inicial = (await crear({}).expect(201)).body as Fila;
    expect(inicial).toEqual({
      id_texto: inicial.id_texto,
      estado_recurso: 'BORRADOR',
      resultado_validacion_lenguaje: 'APROBADO',
    });
    expect((await consultar().expect(200)).body).toMatchObject({
      respaldo: true,
    });
    await post(
      ruta + '/' + inicial.id_texto + '/publicar',
      'coordinador',
    ).expect(200);
    expect((await consultar().expect(200)).body).toEqual({
      texto_brisa: base.texto_brisa,
      tono: 'CALIDO',
      respaldo: false,
    });
    await get('admin', ruta + '/alertas').expect(200, []);
    const segunda = (
      await post(ruta + '/' + inicial.id_texto + '/versiones', 'coordinador')
        .send({ ...base, texto_brisa: 'Hola, estoy aquí contigo' })
        .expect(201)
    ).body as Fila;
    expect((await consultar().expect(200)).body).toMatchObject({
      texto_brisa: base.texto_brisa,
    });
    await post(ruta + '/' + segunda.id_texto + '/publicar', 'admin').expect(
      200,
    );
    expect((await consultar().expect(200)).body).toMatchObject({
      texto_brisa: 'Hola, estoy aquí contigo',
    });
    await post(ruta + '/' + segunda.id_texto + '/restaurar', 'admin')
      .send({ version_recurso: '1' })
      .expect(200);
    expect((await consultar().expect(200)).body).toMatchObject({
      texto_brisa: base.texto_brisa,
    });
    const { rows } = await db.query<{
      narrativa: number;
      administrativa: number;
      fugas: number;
    }>(
      `SELECT (SELECT count(*)::int FROM gamificacion.bitacora WHERE tipo_evento='GESTION_RECURSO_BRISA') AS narrativa,
       (SELECT count(*)::int FROM administrativo.bitacora_auditoria WHERE recurso_afectado='TEXTO_BRISA') AS administrativa,
       (SELECT count(*)::int FROM gamificacion.bitacora WHERE estado_nuevo::text LIKE '%Hola%') AS fugas`,
    );
    expect(rows[0]).toEqual({ narrativa: 5, administrativa: 5, fugas: 0 });
  });

  it('registra el motivo del 422 en el borrador y protege la versión publicada', async () => {
    const casos = [
      {
        datos: { texto_brisa: 'Es tu culpa, tienes que volver' },
        resultado: 'RECHAZADO_TERMINO_PROHIBIDO',
      },
      {
        datos: {
          texto_brisa: 'Hola, tu recaída',
          canal_texto: 'NOTIFICACION_PUSH',
        },
        resultado: 'RECHAZADO_PRIVACIDAD',
      },
      {
        datos: { texto_brisa: 'Hola, tu ansiedad', canal_texto: 'CAMPANA' },
        resultado: 'RECHAZADO_PRIVACIDAD',
      },
      {
        datos: {
          situacion_voz: 'SOS',
          tono: 'CALMADO',
          texto_brisa: '¡Felicidades!',
        },
        resultado: 'RECHAZADO_TONO',
      },
      {
        datos: { situacion_voz: 'RECAIDA', tono: 'ALEGRE_SIN_EXAGERAR' },
        resultado: 'RECHAZADO_TONO',
      },
      {
        datos: { texto_brisa: 'Hola, ' + 'a'.repeat(160) },
        resultado: 'RECHAZADO_TERMINO_PROHIBIDO',
      },
    ];
    for (const { datos, resultado } of casos) {
      const rechazo = (await crear(datos).expect(422)).body as Fila;
      expect(rechazo).toMatchObject({
        estado_recurso: 'BORRADOR',
        resultado_validacion_lenguaje: resultado,
      });
      await post(ruta + '/' + rechazo.id_texto + '/publicar', 'admin').expect(
        422,
      );
      const lista = (await get('coordinador', ruta).expect(200)).body as Fila[];
      expect(lista.find((t) => t.id_texto === rechazo.id_texto)).toMatchObject({
        resultado_validacion_lenguaje: resultado,
        estado_recurso: 'BORRADOR',
      });
    }
    expect((await consultar().expect(200)).body).toMatchObject({
      texto_brisa: base.texto_brisa,
    });
    expect((await consultar('SOS').expect(200)).body).toMatchObject({
      respaldo: true,
    });
  });

  it('revalida el vocabulario de M07 antes de publicar y al resolver cada canal', async () => {
    const datos = {
      situacion_voz: 'INACTIVIDAD',
      tono: 'SUAVE',
      canal_texto: 'CAMPANA',
      texto_brisa: 'Cuando quieras, aquí estaré',
    };
    const publicado = (await crear(datos).expect(201)).body as Fila;
    await post(ruta + '/' + publicado.id_texto + '/publicar', 'admin').expect(
      200,
    );
    const borrador = (
      await crear({ ...datos, texto_brisa: 'Aquí sigo contigo' }).expect(201)
    ).body as Fila;
    await db.query(
      "INSERT INTO notificaciones.terminos_restringidos(normalizado,termino,posicion) VALUES('aqui','aquí',9999)",
    );
    try {
      await post(
        ruta + '/' + borrador.id_texto + '/publicar',
        'coordinador',
      ).expect(422);
      expect(
        (await consultar('INACTIVIDAD', 'CAMPANA').expect(200)).body,
      ).toMatchObject({ respaldo: true });
      expect(
        (await consultar('BIENVENIDA', 'APP').expect(200)).body,
      ).toMatchObject({ respaldo: false });
      expect(
        (await consultar('INACTIVIDAD', 'NOTIFICACION_PUSH').expect(200)).body,
      ).toMatchObject({ respaldo: true });
    } finally {
      await db.query(
        "DELETE FROM notificaciones.terminos_restringidos WHERE normalizado='aqui'",
      );
    }
  });

  it('serializa las versiones y garantiza una sola publicación por situación y canal', async () => {
    const crearFrase = (texto_brisa: string) =>
      crear({ situacion_voz: 'TOQUE_CONTEXTUAL', texto_brisa }).expect(201);
    const respuestas = await Promise.all([
      crearFrase('Hola, aquí estoy'),
      crearFrase('Estoy contigo'),
    ]);
    await Promise.all(
      respuestas.map((r) =>
        post(
          ruta + '/' + (r.body as Fila).id_texto + '/publicar',
          'admin',
        ).expect(200),
      ),
    );
    const { rows } = await db.query<{
      versiones: number;
      series: number;
      publicadas: number;
    }>(
      "SELECT count(*)::int versiones, count(DISTINCT id_serie)::int series, count(*) FILTER (WHERE estado='PUBLICADO')::int publicadas FROM gamificacion.texto_brisa WHERE situacion='TOQUE_CONTEXTUAL' AND canal='APP'",
    );
    expect(rows[0]).toEqual({ versiones: 2, series: 1, publicadas: 1 });
  });
});
