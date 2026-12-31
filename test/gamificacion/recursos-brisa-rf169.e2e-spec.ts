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
import { SessionTokenHasher } from '../../src/modules/usuarios/application/ports/session-token-hasher';
import { SessionCookieConfig } from '../../src/modules/usuarios/application/ports/session-cookie-config';

const url = process.env.BRISA_RECURSOS_TEST_DATABASE_URL;
const conBd = url ? describe : describe.skip;
const ruta = '/api/v1/m06/admin/recursos';
const identidad = '/api/v1/m06/recursos/identidad';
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

conBd('RF-169 y RF-109 · recursos de Brisa con sesión y PostgreSQL', () => {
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
      process.env.BRISA_RECURSOS_TEST_APP_DATABASE_URL ?? url;
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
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

  it('protege el catálogo, aísla a Diseño y rechaza escrituras sin permiso o sin CSRF', async () => {
    await http().get(ruta).expect(401);
    await get('estudiante', ruta).expect(403);
    await get('diseno', '/admin/narrativa/estructura/capitulos').expect(403);
    await get('diseno', '/usuarios/buscar').expect(403);
    for (const cuenta of ['admin', 'coordinador'] as const) {
      await post(ruta, cuenta)
        .field('tipo_recurso', 'IMAGEN_ETAPA')
        .expect(403);
      await get(cuenta, ruta + '?tipo_recurso=ACCESORIO').expect(200, []);
    }
    await http()
      .post(ruta)
      .set('Cookie', tokens.get('diseno')!.cookie)
      .expect(403);
    const respuesta = await get(
      'diseno',
      ruta + '?tipo_recurso=ACCESORIO',
    ).expect(200);
    const catalogo = respuesta.body as Fila[];
    expect(catalogo.map((p) => p.nombre)).toEqual([
      'Bufanda',
      'Mochila pequeña',
      'Sombrero de hoja',
      'Farol pequeño',
      'Cinta con flor',
      'Gafas redondas',
      'Capa impermeable',
      'Cuaderno pequeño',
      'Audífonos de bellota',
      'Mariposa compañera',
    ]);
    expect(catalogo[0]).toMatchObject({
      orden: 1,
      estado_recurso: 'BORRADOR',
      url: null,
      texto_alternativo: null,
    });
    bufanda = catalogo[0].id_recurso;
    expect(objetos.size).toBe(0);
  });

  it('usa el logo hasta publicar, conserva el arte anterior y permite restaurar', async () => {
    const vista = identidad + '?id_etapa=BROTE';
    expect((await http().get(vista).expect(200)).body).toMatchObject({
      respaldo: true,
    });
    const datos = {
      id_etapa: 'BROTE',
      expresion: 'null',
      texto_alternativo: 'Brisa como brote',
    };
    const primera = (await cargar('IMAGEN_ETAPA', datos).expect(201))
      .body as Fila;
    etapa = primera.id_recurso;
    expect(primera).toMatchObject({
      estado_recurso: 'BORRADOR',
      version_recurso: '1',
      peso_kb: 1,
    });
    expect((await http().get(vista).expect(200)).body).toMatchObject({
      respaldo: true,
    });
    await post(ruta + '/' + etapa + '/publicar').expect(200);
    expect((await http().get(vista).expect(200)).body).toMatchObject({
      url: primera.url,
      version_recurso: '1',
    });
    const segunda = (
      await cargar('IMAGEN_ETAPA', {
        ...datos,
        texto_alternativo: 'Brote renovado',
      }).expect(201)
    ).body as Fila;
    expect(segunda).toMatchObject({ id_recurso: etapa, version_recurso: '2' });
    const clave = new URL(segunda.url!).pathname.slice(1);
    const objeto = objetos.get(clave)!;
    objetos.delete(clave);
    await post(ruta + '/' + etapa + '/publicar').expect(500);
    objetos.set(clave, objeto);
    expect(
      (await get('admin', ruta + '?tipo_recurso=IMAGEN_ETAPA').expect(200))
        .body,
    ).toMatchObject([{ url: primera.url, version_recurso: '1' }]);
    await post(ruta + '/' + etapa + '/restaurar')
      .send({ version_recurso: '2' })
      .expect(409);
    await post(ruta + '/' + etapa + '/publicar').expect(200);
    expect((await http().get(vista).expect(200)).body).toMatchObject({
      url: segunda.url,
    });
    await post(ruta + '/' + etapa + '/restaurar')
      .send({ version_recurso: '1' })
      .expect(200);
    expect((await http().get(vista).expect(200)).body).toMatchObject({
      url: primera.url,
    });
    await get('admin', ruta + '/' + etapa + '/versiones').expect(403);
    const versiones = (
      await get('diseno', ruta + '/' + etapa + '/versiones').expect(200)
    ).body as Fila[];
    expect(versiones.map((v) => v.estado_recurso)).toEqual([
      'ARCHIVADO',
      'PUBLICADO',
    ]);
    const { rows } = await db.query(
      "SELECT (SELECT count(*)::int FROM gamificacion.bitacora WHERE id_recurso_narrativo=$1 AND tipo_evento='GESTION_RECURSO_BRISA') AS narrativa, (SELECT count(*)::int FROM administrativo.bitacora_auditoria WHERE id_recurso=$1 AND estado_accion='EXITOSA') AS administrativa",
      [etapa],
    );
    expect(rows[0]).toEqual({ narrativa: 5, administrativa: 5 });
  });

  it('descarta cargas rechazadas y evita publicar sin texto alternativo', async () => {
    const datos = { id_recurso: bufanda };
    const antes = objetos.size;
    await cargar('ACCESORIO', datos, Buffer.from('otro'), 'image/jpeg').expect(
      415,
    );
    await cargar(
      'ACCESORIO',
      datos,
      Buffer.from('<svg viewBox="0 0 100 100"><script/></svg>'),
    ).expect(422);
    await cargar('ACCESORIO', datos, Buffer.alloc(300 * 1024 + 1)).expect(422);
    await cargar(
      'ACCESORIO',
      datos,
      Buffer.from('<svg viewBox="0 0 120 100"/>'),
    ).expect(422);
    expect(objetos.size).toBe(antes);
    await cargar('ACCESORIO', datos).expect(201);
    await post(ruta + '/' + bufanda + '/publicar').expect(400);
    await cargar('ACCESORIO', {
      ...datos,
      texto_alternativo: 'Bufanda de Brisa',
    }).expect(201);
    await post(ruta + '/' + bufanda + '/publicar').expect(200);
    expect(
      (await get('coordinador', ruta + '?tipo_recurso=ACCESORIO').expect(200))
        .body,
    ).toMatchObject([{ id_recurso: bufanda, version_recurso: '2' }]);
  });

  it('impide archivar las versiones usadas en una semana publicada', async () => {
    const fondo = await sharp({
      create: { width: 120, height: 80, channels: 3, background: '#236611' },
    })
      .webp()
      .toBuffer();
    const pieza = (
      await cargar(
        'ESCENARIO',
        { nombre: 'Bosque', texto_alternativo: 'Bosque de Brisa' },
        fondo,
        'image/webp',
      ).expect(201)
    ).body as Fila;
    escenario = pieza.id_recurso;
    await post(ruta + '/' + escenario + '/publicar').expect(200);
    const { rows } = await db.query<{ id_capitulo: string }>(
      "INSERT INTO gamificacion.capitulo(id_fase,orden_capitulo) VALUES('INICIO',1) RETURNING id_capitulo",
    );
    await db.query(
      `INSERT INTO gamificacion.contenido_capitulo(id_capitulo,estado,titulo,texto_historia,mensaje_terapeutico,id_etapa,expresion,accesorios,id_version_escenario,creado_por,fecha_publicacion)
      VALUES($1,'PUBLICADO','Bosque','Historia','Mensaje','BROTE','TRANQUILA',
      ARRAY[(SELECT id_version_publicada FROM gamificacion.recurso WHERE id_recurso=$2)],
      (SELECT id_version_publicada FROM gamificacion.recurso WHERE id_recurso=$3),$4,now())`,
      [rows[0].id_capitulo, bufanda, escenario, tokens.get('admin')!.id],
    );
    await cargar('ACCESORIO', {
      id_recurso: bufanda,
      texto_alternativo: 'Otra bufanda',
    }).expect(201);
    await post(ruta + '/' + bufanda + '/publicar').expect(200);
    for (const id of [bufanda, escenario])
      await post(ruta + '/' + id + '/archivar').expect(409);
  });

  it('publica un solo conjunto para notificaciones y restaura sus tres PNG', async () => {
    const png = (width: number) =>
      sharp({
        create: { width, height: width, channels: 4, background: '#338822' },
      })
        .png()
        .toBuffer();
    const [a, b, c] = await Promise.all([png(192), png(512), png(32)]);
    const iconos = () =>
      post(ruta)
        .field('tipo_recurso', 'IMAGEN_FIJA_NOTIFICACION')
        .field('texto_alternativo', 'Brisa')
        .attach('icono_192', a, 'a.png')
        .attach('icono_512', b, 'b.png')
        .attach('badge', c, 'c.png');
    const primera = (await iconos().expect(201)).body as Fila;
    const id = primera.id_recurso;
    await post(ruta + '/' + id + '/publicar').expect(200);
    const original = (await http().get(identidad).expect(200)).body as Fila & {
      variantes: Record<string, string>;
    };
    expect(original.url).toBe(primera.url);
    expect(original.variantes.icono_192).toBe(primera.url);
    expect(original.variantes.icono_512).toMatch(/^https:\/\//);
    expect(original.variantes.badge).toMatch(/^https:\/\//);
    expect((await iconos().expect(201)).body).toMatchObject({
      id_recurso: id,
      version_recurso: '2',
    });
    await post(ruta + '/' + id + '/publicar').expect(200);
    await post(ruta + '/' + id + '/restaurar')
      .send({ version_recurso: '1' })
      .expect(200);
    expect((await http().get(identidad).expect(200)).body).toEqual(original);
    await post(ruta + '/' + id + '/archivar').expect(200);
    expect((await http().get(identidad).expect(200)).body).toMatchObject({
      respaldo: true,
    });
  });

  it('serializa versiones concurrentes y bloquea la cuenta de diseño revocada', async () => {
    const crear = () =>
      cargar('RECURSO_DINAMICO_M06', {
        id_etapa: 'SEMILLA',
        expresion: 'ALEGRE',
        texto_alternativo: 'Brisa alegre',
      }).expect(201);
    const respuestas = await Promise.all([crear(), crear()]);
    const versiones = respuestas.map((r) => r.body as Fila);
    expect(versiones[0].id_recurso).toBe(versiones[1].id_recurso);
    expect(versiones.map((v) => v.version_recurso).sort()).toEqual(['1', '2']);
    await db.query(
      'UPDATE usuario.permiso_diseno_brisa SET activo=false WHERE id_usuario=$1',
      [tokens.get('diseno')!.id],
    );
    await get('diseno', ruta).expect(403);
    await get('diseno', '/usuarios/buscar').expect(403);
    await post(ruta + '/' + etapa + '/archivar').expect(403);
  });
});
