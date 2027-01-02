import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { SchedulerRegistry } from '@nestjs/schedule';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { Client } from 'pg';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { ConsultaMapeoNarrativoPort } from '../../src/modules/gamificacion/application/ports/consulta-mapeo-narrativo.port';
import { PrismaAuditoriaAdministrativaAdapter } from '../../src/shared/infrastructure/persistence/prisma-auditoria-administrativa.adapter';
import { PublicarEventosContenidoCron } from '../../src/modules/cronograma/infrastructure/cron/publicar-eventos-contenido.cron';
import { ProcesoDiarioCron } from '../../src/modules/seguimiento/infrastructure/cron/proceso-diario.cron';
import { SessionTokenHasher } from '../../src/modules/usuarios/application/ports/session-token-hasher';
import { SessionCookieConfig } from '../../src/modules/usuarios/application/ports/session-cookie-config';

const url = process.env.BRISA_MAPEO_TEST_DATABASE_URL;
const conBd = url ? describe : describe.skip;
const ruta = '/api/v1/m06/admin/mapeo';
const capitulos = '/api/v1/m06/admin/capitulos';
const usuarios = {
  diseno: 'ADMINISTRATIVO',
  admin: 'ADMINISTRATIVO',
  coordinador: 'COORDINADOR_PSI',
  estudiante: 'ESTUDIANTE',
};
type Cuenta = keyof typeof usuarios;
conBd('RF-121 · mapeo de semanas con sesión y PostgreSQL', () => {
  jest.setTimeout(90_000);
  let app: INestApplication<Server>;
  let db: Client;
  const tokens = new Map<
    Cuenta,
    { cookie: string; csrf: string; id: string }
  >();
  const original = process.env.DATABASE_URL;
  const cronograma = randomUUID();
  const unidades: string[] = [];
  const ids: string[] = [];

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
      process.env.BRISA_MAPEO_TEST_APP_DATABASE_URL ?? url;
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PublicarEventosContenidoCron)
      .useValue({})
      .overrideProvider(ProcesoDiarioCron)
      .useValue({})
      .compile();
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
    // El mapeo no depende de los procesos periódicos de otros módulos.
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
  const put = (body: object, cuenta: Cuenta = 'admin') =>
    http()
      .put(ruta)
      .set('Cookie', tokens.get(cuenta)!.cookie)
      .set('x-csrf-token', tokens.get(cuenta)!.csrf)
      .send(body);
  const vinculo = (semana: number, capitulo: number) => ({
    id_unidad_temporal: unidades[semana],
    id_capitulo_narrativo: ids[capitulo],
    orden_ejecucion: 1,
  });
  const consultar = () =>
    get('admin', ruta + '?id_cronograma=' + cronograma).expect(200);
  const contenido = (n: number) => capitulos + '/' + ids[n] + '/contenido';

  beforeAll(async () => {
    await db.query(
      'INSERT INTO cronograma.cronogramas(id_cronograma,nombre_cronograma) VALUES($1,$2)',
      [cronograma, cronograma],
    );
    for (let i = 0; i < 5; i++) {
      unidades.push(randomUUID());
      await db.query(
        `INSERT INTO cronograma.unidades_temporales(id_unidad_temporal,id_cronograma,nombre_unidad,orden_unidad,fecha_inicio,fecha_fin,tiene_historia)
        VALUES($1,$2,$3,$4,DATE '2030-01-01'+7*($4::int-1),DATE '2030-01-07'+7*($4::int-1),$5)`,
        [unidades[i], cronograma, 'Semana ' + (i + 1), i + 1, i !== 4],
      );
    }
    for (const fase of ['INICIO', 'DESARROLLO', 'CIERRE']) {
      const creado = await post(
        '/admin/narrativa/estructura/capitulos',
        'admin',
      )
        .send({ id_fase: fase, orden_capitulo: 1 })
        .expect(201);
      ids.push((creado.body as { id_capitulo: string }).id_capitulo);
    }
  });

  it('restringe el acceso, audita denegaciones y exige CSRF', async () => {
    await http().get(ruta).expect(401);
    for (const cuenta of ['estudiante', 'diseno'] as const) {
      await get(cuenta, ruta).expect(403);
      await put({ mapeos: [] }, cuenta).expect(403);
    }
    await http()
      .put(ruta)
      .set('Cookie', tokens.get('admin')!.cookie)
      .send({ mapeos: [] })
      .expect(403);
    const denegadas = await db.query(
      `SELECT count(*)::int AS total FROM administrativo.bitacora_auditoria
      WHERE id_usuario_administrativo=ANY($1::uuid[]) AND recurso_afectado='MAPEO_NARRATIVO' AND estado_accion='DENEGADA'`,
      [[tokens.get('estudiante')!.id, tokens.get('diseno')!.id]],
    );
    expect(denegadas.rows).toEqual([{ total: 4 }]);
  });

  it('previsualiza en orden de semana sin escribir y guarda el mismo mapeo de HU-06', async () => {
    const propuesta = { mapeos: [vinculo(2, 2), vinculo(0, 0), vinculo(1, 1)] };
    const previa = await post(ruta + '/vista-previa', 'admin')
      .send(propuesta)
      .expect(200);
    expect(previa.body).toMatchObject({
      unidades: unidades.slice(0, 4).map((id) => ({ id_unidad_temporal: id })),
      secuencia: ['INICIO', 'DESARROLLO', 'CIERRE'].map((id_fase, i) => ({
        id_fase,
        orden_unidad: i + 1,
      })),
    });
    expect((await consultar()).body).toMatchObject({ mapeos: [] });
    const guardado = await put(propuesta, 'coordinador').expect(200);
    expect(guardado.body).toEqual(previa.body);
    expect((await consultar()).body).toEqual(guardado.body);
    const admin = tokens.get('admin')!;
    await http()
      .put(contenido(0))
      .set('Cookie', admin.cookie)
      .set('x-csrf-token', admin.csrf)
      .send({ id_unidad_temporal: unidades[0], id_etapa_brisa: 'BROTE' })
      .expect(200);
    expect((await consultar()).body).toMatchObject({
      secuencia: [
        { id_etapa_brisa: 'BROTE' },
        { id_etapa_brisa: null },
        { id_etapa_brisa: null },
      ],
    });
    await put({ mapeos: [vinculo(3, 2)] }).expect(200);
    expect((await consultar()).body).toMatchObject({
      mapeos: [vinculo(0, 0), vinculo(1, 1), vinculo(3, 2)],
    });
  });

  it('rechaza referencias inválidas, repetidas o fuera de orden sin guardar parcialmente', async () => {
    const antes = await consultar();
    await put({
      mapeos: [{ ...vinculo(0, 0), id_unidad_temporal: randomUUID() }],
    }).expect(404);
    await put({
      mapeos: [{ ...vinculo(0, 0), id_capitulo_narrativo: randomUUID() }],
    }).expect(404);
    await put({ mapeos: [vinculo(4, 0)] }).expect(422);
    await put({ mapeos: [vinculo(0, 0), vinculo(0, 1)] }).expect(422);
    await put({ mapeos: [vinculo(0, 0), vinculo(1, 0)] }).expect(422);
    await put({ mapeos: [vinculo(1, 2), vinculo(2, 1)] }).expect(422);
    await put({ mapeos: [{ ...vinculo(0, 0), orden_ejecucion: 2 }] }).expect(
      422,
    );
    await put({ mapeos: [] }).expect(422);
    await put({ mapeos: [], reemplazar: true }).expect(422);
    await put({ mapeos: [vinculo(2, 2), vinculo(4, 0)] }).expect(422);
    expect((await consultar()).body).toEqual(antes.body);
  });

  it('serializa actualizaciones parciales concurrentes sin perder vínculos', async () => {
    const respuestas = await Promise.all([
      put({ mapeos: [{ ...vinculo(0, 0), estado_mapeo: 'INACTIVO' }] }),
      put({ mapeos: [{ ...vinculo(3, 2), estado_mapeo: 'ACTIVO' }] }),
    ]);
    expect(respuestas.map((r) => r.status)).toEqual([200, 200]);
    expect((await consultar()).body).toMatchObject({
      mapeos: [
        { ...vinculo(0, 0), estado_mapeo: 'INACTIVO' },
        { ...vinculo(1, 1), estado_mapeo: 'BORRADOR' },
        { ...vinculo(3, 2), estado_mapeo: 'ACTIVO' },
      ],
    });
  });

  it('no permite retroceder respecto al perfil activo ni al contenido ya definido', async () => {
    const estudiante = tokens.get('estudiante')!.id;
    await db.query(
      `INSERT INTO gamificacion.perfil_narrativo(id_usuario,id_capitulo_activo,id_fase,id_etapa)
      VALUES($1,$2,'DESARROLLO','PLANTA_JOVEN')`,
      [estudiante, ids[1]],
    );
    await db.query(
      "UPDATE gamificacion.contenido_capitulo SET id_etapa='BROTE' WHERE id_capitulo=$1",
      [ids[0]],
    );
    const admin = tokens.get('admin')!;
    await http()
      .put(contenido(2))
      .set('Cookie', admin.cookie)
      .set('x-csrf-token', admin.csrf)
      .send({ id_unidad_temporal: unidades[3], id_etapa_brisa: 'BROTE' })
      .expect(422);
    await db.query(
      `INSERT INTO gamificacion.contenido_capitulo(id_capitulo,creado_por,id_etapa) VALUES($1,$2,'BROTE')`,
      [ids[2], admin.id],
    );
    await put({ mapeos: [vinculo(2, 2)] }).expect(422);
    await db.query(
      "UPDATE gamificacion.contenido_capitulo SET id_etapa='FLORACION' WHERE id_capitulo=$1",
      [ids[2]],
    );
  });

  it('revierte todos los cambios ante un fallo dentro de la transacción', async () => {
    const antes = await consultar();
    const auditoria = jest
      .spyOn(app.get(PrismaAuditoriaAdministrativaAdapter), 'registrarEn')
      .mockRejectedValueOnce(new Error('fallo de prueba'));
    try {
      await put({
        id_cronograma: cronograma,
        reemplazar: true,
        mapeos: [vinculo(1, 0), vinculo(2, 1)],
      }).expect(500);
      expect(auditoria).toHaveBeenCalled();
      expect((await consultar()).body).toEqual(antes.body);
    } finally {
      auditoria.mockRestore();
    }
  });

  it('preserva la semana iniciada y actualiza la caché para nuevas consultas', async () => {
    const estudiante = tokens.get('estudiante')!.id;
    const nuevo = randomUUID();
    const consulta = app.get(ConsultaMapeoNarrativoPort);
    const escenario = randomUUID();
    const version = randomUUID();
    await db.query(
      "INSERT INTO gamificacion.recurso(id_recurso,tipo,nombre) VALUES($1,'ESCENARIO','Puente')",
      [escenario],
    );
    await db.query(
      `INSERT INTO gamificacion.recurso_version(id_version,id_recurso,version,clave_objeto,peso_kb,creado_por)
      VALUES($1,$2,1,'escenario.webp',1,$3)`,
      [version, escenario, tokens.get('admin')!.id],
    );
    // La configuración administrativa puede existir antes de publicar el capítulo.
    await put({
      mapeos: [{ ...vinculo(0, 0), estado_mapeo: 'ACTIVO' }],
    }).expect(200);
    expect(await consulta.resolver(unidades[0], nuevo)).toBeNull();
    await db.query(
      "UPDATE gamificacion.recurso_version SET fecha_publicacion=now(), texto_alternativo='Puente' WHERE id_version=$1",
      [version],
    );
    await db.query(
      "UPDATE gamificacion.recurso SET estado='PUBLICADO',id_version_publicada=$1 WHERE id_recurso=$2",
      [version, escenario],
    );
    const admin = tokens.get('admin')!;
    await http()
      .put(contenido(0))
      .set('Cookie', admin.cookie)
      .set('x-csrf-token', admin.csrf)
      .send({
        id_unidad_temporal: unidades[0],
        titulo_capitulo: 'El puente',
        texto_historia: 'Brisa cruzó el río.',
        mensaje_terapeutico_ligero: 'Puedes ir a tu ritmo.',
        id_etapa_brisa: 'BROTE',
        expresion_brisa: 'TRANQUILA',
        id_escenario: escenario,
      })
      .expect(200);
    await post(capitulos + '/' + ids[0] + '/publicar', 'admin').expect(200);
    await db.query(
      `INSERT INTO gamificacion.semana_vivida(id_usuario,id_capitulo,id_contenido,id_unidad_temporal,id_etapa,expresion,id_version_escenario)
      SELECT $1,id_capitulo,id_contenido,$2,'BROTE','TRANQUILA',$3 FROM gamificacion.contenido_capitulo WHERE id_capitulo=$4`,
      [estudiante, unidades[0], version, ids[0]],
    );
    expect(await consulta.resolver(unidades[0], nuevo)).toBe(ids[0]);
    await put({
      id_cronograma: cronograma,
      reemplazar: true,
      mapeos: [
        { ...vinculo(1, 0), estado_mapeo: 'ACTIVO' },
        vinculo(2, 1),
        vinculo(3, 2),
      ],
    }).expect(200);
    expect(await consulta.resolver(unidades[0], nuevo)).toBeNull();
    expect(await consulta.resolver(unidades[1], nuevo)).toBe(ids[0]);
    expect(await consulta.resolver(unidades[0], estudiante)).toBe(ids[0]);
    expect((await get('admin', contenido(0)).expect(200)).body).toMatchObject({
      id_unidad_temporal: unidades[1],
    });
    expect(
      (
        await db.query(
          'SELECT id_capitulo_activo,id_etapa FROM gamificacion.perfil_narrativo WHERE id_usuario=$1',
          [estudiante],
        )
      ).rows,
    ).toEqual([{ id_capitulo_activo: ids[1], id_etapa: 'PLANTA_JOVEN' }]);
    await put({
      id_cronograma: cronograma,
      reemplazar: true,
      mapeos: [],
    }).expect(200);
    expect((await consultar()).body).toMatchObject({ mapeos: [] });
    expect(await consulta.resolver(unidades[0], estudiante)).toBe(ids[0]);
  });
});
