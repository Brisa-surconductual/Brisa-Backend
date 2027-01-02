import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { SchedulerRegistry } from '@nestjs/schedule';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { Client } from 'pg';
import sharp from 'sharp';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { AlmacenamientoBrisaPort } from '../../src/modules/gamificacion/application/ports/archivos-brisa.port';
import { ProcesoDiarioCron } from '../../src/modules/seguimiento/infrastructure/cron/proceso-diario.cron';
import { SessionTokenHasher } from '../../src/modules/usuarios/application/ports/session-token-hasher';
import { SessionCookieConfig } from '../../src/modules/usuarios/application/ports/session-cookie-config';

const url = process.env.BRISA_SEMANA_TEST_DATABASE_URL;
const conBd = url ? describe : describe.skip;
const ruta = '/api/v1/m06/admin/recursos';
const capitulos = '/api/v1/m06/admin/capitulos';
const svg = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g id="cuerpo"><circle r="20"/></g></svg>',
);
const usuarios = {
  diseno: 'ADMINISTRATIVO',
  admin: 'ADMINISTRATIVO',
  coordinador: 'COORDINADOR_PSI',
  estudiante: 'ESTUDIANTE',
};
type Cuenta = keyof typeof usuarios;
type Fila = {
  id_recurso: string;
  nombre: string;
  estado_recurso: string;
  version_recurso: string;
  url: string | null;
};

conBd('RF-114 y RF-109 · semana de la historia con sesión y PostgreSQL', () => {
  jest.setTimeout(90_000);
  let app: INestApplication<Server>;
  let db: Client;
  const objetos = new Map<string, { buffer: Buffer; mimetype: string }>();
  const tokens = new Map<
    Cuenta,
    { cookie: string; csrf: string; id: string }
  >();
  const original = process.env.DATABASE_URL;
  let bufanda: string;
  let escenario: string;
  let etapa: string;
  let mochila: string;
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
      process.env.BRISA_SEMANA_TEST_APP_DATABASE_URL ?? url;
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ProcesoDiarioCron)
      .useValue({})
      .overrideProvider(AlmacenamientoBrisaPort)
      .useValue({
        guardar(clave: string, archivo: { buffer: Buffer; mimetype: string }) {
          objetos.set(clave, archivo);
        },
        leer(clave: string) {
          const objeto = objetos.get(clave);
          if (!objeto) throw new Error('Objeto ausente');
          return objeto;
        },
        eliminar(clave: string) {
          objetos.delete(clave);
        },
        url(clave: string) {
          return 'https://arte.example.test/' + clave;
        },
      })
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
    // El flujo de capítulos no depende de los procesos periódicos de otros módulos.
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
  const cargar = (
    tipo: string,
    datos: Record<string, string>,
    archivo = svg,
    contentType = 'image/svg+xml',
  ) =>
    post(ruta)
      .field('tipo_recurso', tipo)
      .field(datos)
      .attach('archivo', archivo, { filename: 'pieza', contentType });

  const path = (n: number) => capitulos + '/' + ids[n];
  const guardar = (n: number, datos: object, cuenta: Cuenta = 'admin') =>
    http()
      .put(path(n) + '/contenido')
      .set('Cookie', tokens.get(cuenta)!.cookie)
      .set('x-csrf-token', tokens.get(cuenta)!.csrf)
      .send(datos);
  const publicar = (n: number) => post(path(n) + '/publicar', 'coordinador');
  const datos = (n: number, etapaBrisa = 'BROTE') => ({
    id_unidad_temporal: unidades[n],
    titulo_capitulo: 'El puente',
    texto_historia: 'El río seguía su camino.\nBrisa miró la otra orilla.',
    mensaje_terapeutico_ligero: 'Puedes ir a tu ritmo.',
    id_etapa_brisa: etapaBrisa,
    expresion_brisa: 'TRANQUILA',
    id_escenario: escenario,
  });

  beforeAll(async () => {
    const cronograma = randomUUID();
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

  it('restringe el formulario y las escrituras por sesión, rol, diseño y CSRF', async () => {
    await http()
      .get(capitulos + '/opciones')
      .expect(401);
    for (const cuenta of ['estudiante', 'diseno'] as const) {
      await get(cuenta, path(0) + '/contenido').expect(403);
      await guardar(0, {}, cuenta).expect(403);
      await post(path(0) + '/publicar', cuenta).expect(403);
    }
    await http()
      .put(path(0) + '/contenido')
      .set('Cookie', tokens.get('admin')!.cookie)
      .send({})
      .expect(403);
    await get('admin', capitulos + '/' + randomUUID() + '/contenido').expect(
      404,
    );
    await publicar(0).expect(422);
    await guardar(0, {}).expect(422);
    await guardar(0, { id_unidad_temporal: unidades[4] }).expect(422);
    await guardar(0, {
      id_unidad_temporal: unidades[0],
      id_etapa_brisa: 'ARBOL',
    }).expect(400);
  });

  it('precarga la unidad marcada, el logo de respaldo y después el arte publicado en orden', async () => {
    const opciones =
      capitulos +
      '/opciones?id_etapa_brisa=BROTE&id_unidad_temporal=' +
      unidades[0];
    const inicial = await get('admin', opciones).expect(200);
    expect(inicial.body).toMatchObject({
      id_unidad_temporal: unidades[0],
      brisa: { respaldo: true },
      accesorios: [],
      escenarios: [],
    });
    await get(
      'admin',
      capitulos + '/opciones?id_unidad_temporal=' + unidades[4],
    ).expect(422);
    const catalogo = (
      await get('diseno', ruta + '?tipo_recurso=ACCESORIO').expect(200)
    ).body as Fila[];
    bufanda = catalogo[0].id_recurso;
    mochila = catalogo[1].id_recurso;
    await guardar(0, {
      id_unidad_temporal: unidades[0],
      accesorios_brisa: [bufanda],
    }).expect(422);
    for (const id of [mochila, bufanda]) {
      await cargar('ACCESORIO', {
        id_recurso: id,
        texto_alternativo: 'Accesorio de Brisa',
      }).expect(201);
      await post(ruta + '/' + id + '/publicar').expect(200);
    }
    etapa = (
      (
        await cargar('IMAGEN_ETAPA', {
          id_etapa: 'BROTE',
          expresion: 'null',
          texto_alternativo: 'Brisa como brote',
        }).expect(201)
      ).body as Fila
    ).id_recurso;
    await post(ruta + '/' + etapa + '/publicar').expect(200);
    const fondo = await sharp({
      create: { width: 120, height: 80, channels: 3, background: '#236611' },
    })
      .webp()
      .toBuffer();
    escenario = (
      (
        await cargar(
          'ESCENARIO',
          { nombre: 'Bosque', texto_alternativo: 'Un bosque' },
          fondo,
          'image/webp',
        ).expect(201)
      ).body as Fila
    ).id_recurso;
    await post(ruta + '/' + escenario + '/publicar').expect(200);
    const vista = await get('coordinador', opciones).expect(200);
    expect(vista.body).toMatchObject({
      unidades: unidades.slice(0, 4).map((id) => ({ id_unidad_temporal: id })),
      brisa: { id_recurso: etapa, id_etapa: 'BROTE' },
      accesorios: [
        {
          id_recurso: bufanda,
          orden: 1,
          uso_sugerido: 'Semanas difíciles, abrigo',
        },
        { id_recurso: mochila, orden: 2 },
      ],
      escenarios: [{ id_recurso: escenario }],
    });
  });

  it('guarda un borrador parcial, valida el lenguaje y exige contenido al publicar', async () => {
    await guardar(0, { id_unidad_temporal: unidades[0] }).expect(200, {
      estado_capitulo: 'BORRADOR',
      version_contenido: '1',
    });
    await publicar(0).expect(400);
    await guardar(0, {
      ...datos(0),
      texto_historia: 'Por tu culpa, Brisa está triste.',
    }).expect(422);
    await guardar(0, { ...datos(0), id_escenario: bufanda }).expect(422);
    await guardar(0, { ...datos(0), accesorios_brisa: [escenario] }).expect(
      422,
    );
    await guardar(0, {
      ...datos(0),
      accesorios_brisa: [bufanda, bufanda],
    }).expect(400);
    await guardar(0, {
      ...datos(0),
      accesorios_brisa: [mochila, bufanda],
    }).expect(200, { estado_capitulo: 'BORRADOR', version_contenido: '1' });
    expect(
      (await get('admin', path(0) + '/contenido').expect(200)).body,
    ).toMatchObject({ ...datos(0), accesorios_brisa: [bufanda, mochila] });
    await db.query(
      'UPDATE cronograma.unidades_temporales SET tiene_historia=false WHERE id_unidad_temporal=$1',
      [unidades[0]],
    );
    await publicar(0).expect(422);
    await db.query(
      'UPDATE cronograma.unidades_temporales SET tiene_historia=true WHERE id_unidad_temporal=$1',
      [unidades[0]],
    );
    await publicar(0).expect(200, {
      estado_capitulo: 'PUBLICADO',
      version_contenido: '1',
    });
    await post(ruta + '/' + bufanda + '/archivar').expect(409);
    await post(ruta + '/' + escenario + '/archivar').expect(409);
    await guardar(1, { ...datos(1), id_unidad_temporal: unidades[0] }).expect(
      409,
    );
  });

  it('verifica ambas direcciones entre fases y conserva la versión vivida al editar', async () => {
    await guardar(2, datos(2, 'PLANTA_MADURA')).expect(200);
    await publicar(2).expect(200);
    const admin = tokens.get('admin')!;
    await http()
      .patch('/admin/narrativa/estructura/capitulos/' + ids[0])
      .set('Cookie', admin.cookie)
      .set('x-csrf-token', admin.csrf)
      .send({ id_fase: 'CIERRE', orden_capitulo: 2 })
      .expect(422);
    await guardar(1, datos(1, 'SEMILLA')).expect(422);
    await guardar(1, datos(1, 'FLORACION')).expect(422);
    await guardar(1, { ...datos(1), id_unidad_temporal: unidades[3] }).expect(
      422,
    );
    await guardar(1, datos(1, 'PLANTA_JOVEN')).expect(200);
    await publicar(1).expect(200);
    await guardar(1, {
      ...datos(1, 'PLANTA_JOVEN'),
      id_unidad_temporal: unidades[3],
    }).expect(409);
    const estudiante = tokens.get('estudiante')!.id;
    await db.query(
      `INSERT INTO gamificacion.semana_vivida(id_usuario,id_capitulo,id_contenido,id_unidad_temporal,id_etapa,expresion,accesorios,id_version_escenario,fecha_completado)
      SELECT $1,id_capitulo,id_contenido,$2,id_etapa,expresion,accesorios,id_version_escenario,now()
      FROM gamificacion.contenido_capitulo WHERE id_capitulo=$3 AND estado='PUBLICADO'`,
      [estudiante, unidades[1], ids[1]],
    );
    await guardar(1, datos(1, 'BROTE')).expect(422);
    const edicion = {
      ...datos(1, 'PLANTA_MADURA'),
      titulo_capitulo: 'El sendero',
    };
    const respuestas = await Promise.all([
      guardar(1, edicion),
      guardar(1, edicion),
    ]);
    for (const r of respuestas)
      expect(r.body).toEqual({
        estado_capitulo: 'BORRADOR',
        version_contenido: '2',
      });
    const versiones = () =>
      db.query(
        `SELECT version,estado,titulo FROM gamificacion.contenido_capitulo WHERE id_capitulo=$1 ORDER BY version`,
        [ids[1]],
      );
    expect((await versiones()).rows).toEqual([
      { version: 1, estado: 'PUBLICADO', titulo: 'El puente' },
      { version: 2, estado: 'BORRADOR', titulo: 'El sendero' },
    ]);
    const publicaciones = await Promise.all([publicar(1), publicar(1)]);
    for (const r of publicaciones)
      expect(r.body).toEqual({
        estado_capitulo: 'PUBLICADO',
        version_contenido: '2',
      });
    expect((await versiones()).rows).toEqual([
      { version: 1, estado: 'INACTIVO', titulo: 'El puente' },
      { version: 2, estado: 'PUBLICADO', titulo: 'El sendero' },
    ]);
    expect(
      (
        await db.query(
          `SELECT c.version,s.id_etapa FROM gamificacion.semana_vivida s JOIN gamificacion.contenido_capitulo c USING(id_contenido) WHERE s.id_usuario=$1`,
          [estudiante],
        )
      ).rows,
    ).toEqual([{ version: 1, id_etapa: 'PLANTA_JOVEN' }]);
    const auditoria = await db.query<{ accion: string; version: string }>(
      `SELECT detalle ->> 'accion' AS accion, detalle ->> 'version' AS version
      FROM administrativo.bitacora_auditoria WHERE id_recurso=$1 AND accion='GESTION_CONTENIDO_NARRATIVO'`,
      [ids[1]],
    );
    expect(
      auditoria.rows
        .filter((r) => r.accion === 'PUBLICAR')
        .map((r) => r.version)
        .sort(),
    ).toEqual(['1', '2']);
    await post(path(1) + '/inactivar', 'admin').expect(200, {
      estado_capitulo: 'INACTIVO',
      version_contenido: '2',
    });
    expect(
      (
        await db.query(
          'SELECT estado FROM gamificacion.mapeo WHERE id_capitulo=$1',
          [ids[1]],
        )
      ).rows,
    ).toEqual([{ estado: 'INACTIVO' }]);
  });
});
