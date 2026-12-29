import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { SchedulerRegistry } from '@nestjs/schedule';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { Client } from 'pg';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { AlmacenamientoBrisaPort } from '../../src/modules/gamificacion/application/ports/archivos-brisa.port';
import { PublicarEventosContenidoCron } from '../../src/modules/cronograma/infrastructure/cron/publicar-eventos-contenido.cron';
import { ConsultaLogrosNarrativosPort } from '../../src/modules/gamificacion/application/ports/consulta-logros-narrativos.port';
import { PrismaAuditoriaAdministrativaAdapter } from '../../src/shared/infrastructure/persistence/prisma-auditoria-administrativa.adapter';
import { ProcesoDiarioCron } from '../../src/modules/seguimiento/infrastructure/cron/proceso-diario.cron';
import { SessionTokenHasher } from '../../src/modules/usuarios/application/ports/session-token-hasher';
import { SessionCookieConfig } from '../../src/modules/usuarios/application/ports/session-cookie-config';

const url = process.env.BRISA_LOGROS_TEST_DATABASE_URL;
const conBd = url ? describe : describe.skip;
const ruta = '/api/v1/m06/admin/recursos';
const logros = '/api/v1/m06/admin/logros';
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

conBd('RF-115 · catálogo de logros con sesión y PostgreSQL', () => {
  jest.setTimeout(90_000);
  let app: INestApplication<Server>;
  let db: Client;
  const objetos = new Map<string, { buffer: Buffer; mimetype: string }>();
  const tokens = new Map<
    Cuenta,
    { cookie: string; csrf: string; id: string }
  >();
  const original = process.env.DATABASE_URL;
  let imagen: string;
  let urlImagen: string | null;
  let capitulo: string;
  let primerTramo: string;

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
      process.env.BRISA_LOGROS_TEST_APP_DATABASE_URL ?? url;
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PublicarEventosContenidoCron)
      .useValue({})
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
    // El catálogo de logros no depende de los procesos periódicos de otros módulos.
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

  const crear = (body: object, cuenta: Cuenta = 'admin') =>
    post(logros, cuenta).send(body);
  const editar = (id: string, body: object, cuenta: Cuenta = 'admin') =>
    http()
      .patch(logros + '/' + id)
      .set('Cookie', tokens.get(cuenta)!.cookie)
      .set('x-csrf-token', tokens.get(cuenta)!.csrf)
      .send(body);
  const fase = () => ({
    nombre_logro: 'Primer tramo',
    descripcion_logro: 'Llegaste al inicio del camino.',
    condicion_desbloqueo: 'FASE_ALCANZADA',
    id_capitulo: null,
    id_fase_narrativa: 'INICIO',
    recurso_visual_logro: imagen,
    estado_logro: 'BORRADOR',
  });
  const activar = { estado_logro: 'ACTIVO' };
  const inactivar = { estado_logro: 'INACTIVO' };
  const activos = () => app.get(ConsultaLogrosNarrativosPort).activos();

  beforeAll(async () => {
    capitulo = randomUUID();
    await db.query(
      "INSERT INTO gamificacion.capitulo(id_capitulo,id_fase,orden_capitulo) VALUES($1,'INICIO',1)",
      [capitulo],
    );
    await db.query(
      "INSERT INTO gamificacion.perfil_narrativo(id_usuario,id_capitulo_activo,id_fase,id_etapa) VALUES($1,$2,'INICIO','BROTE')",
      [tokens.get('estudiante')!.id, capitulo],
    );
  });

  it('exige sesión, rol de psicología y CSRF, y registra la denegación', async () => {
    await http().get(logros).expect(401);
    for (const cuenta of ['diseno', 'estudiante'] as const) {
      await get(cuenta, logros).expect(403);
      await crear({ nombre_logro: 'Primer tramo' }, cuenta).expect(403);
      await editar(randomUUID(), activar, cuenta).expect(403);
    }
    await http()
      .post(logros)
      .set('Cookie', tokens.get('admin')!.cookie)
      .send(fase())
      .expect(403);
    const denegadas =
      await db.query(`SELECT count(*)::int AS total FROM administrativo.bitacora_auditoria
      WHERE recurso_afectado='LOGRO_NARRATIVO' AND estado_accion='DENEGADA'`);
    expect(denegadas.rows).toEqual([{ total: 6 }]);
    await get('admin', logros + '/' + randomUUID()).expect(404);
    await editar(randomUUID(), activar).expect(404);
  });

  it('rechaza piezas sin publicar, condiciones inválidas y destinos inexistentes', async () => {
    const pieza = (
      await cargar('IMAGEN_ETAPA', {
        id_etapa: 'BROTE',
        texto_alternativo: 'Brote de Brisa',
      }).expect(201)
    ).body as Fila;
    imagen = pieza.id_recurso;
    urlImagen = pieza.url;
    await crear(fase()).expect(422);
    await post(ruta + '/' + imagen + '/publicar').expect(200);
    await crear({ ...fase(), recurso_visual_logro: randomUUID() }).expect(422);
    await crear({
      ...fase(),
      condicion_desbloqueo: 'CAPITULO_COMPLETADO',
      id_fase_narrativa: null,
      id_capitulo: null,
    }).expect(422);
    await crear({ ...fase(), nombre_logro: 'x'.repeat(101) }).expect(400);
    await crear({ ...fase(), descripcion_logro: 'x'.repeat(501) }).expect(400);
    await crear({ ...fase(), nombre_logro: '   ' }).expect(400);
    await crear({ ...fase(), condicion_desbloqueo: 'NIVEL' }).expect(400);
    await crear({ ...fase(), id_fase_narrativa: 'FINAL' }).expect(422);
    await crear({ ...fase(), id_fase_narrativa: null }).expect(422);
    await crear({
      ...fase(),
      condicion_desbloqueo: 'CAPITULO_COMPLETADO',
      id_capitulo: randomUUID(),
      id_fase_narrativa: null,
    }).expect(422);
    await crear({
      ...fase(),
      condicion_desbloqueo: 'PROGRAMA_FINALIZADO',
    }).expect(400);
    await crear({ ...fase(), id_capitulo: capitulo }).expect(400);
    await crear({ ...fase(), ...activar, descripcion_logro: null }).expect(400);
    await crear({ ...fase(), ...activar, recurso_visual_logro: null }).expect(
      400,
    );
    await get('coordinador', logros).expect(200, []);
  });

  it('permite completar un borrador y activa sin crear otra versión', async () => {
    const creado = (await crear({ nombre_logro: 'Primer tramo' }).expect(201))
      .body as { id_logro_narrativo: string };
    primerTramo = creado.id_logro_narrativo;
    await editar(primerTramo, activar).expect(400);
    await editar(primerTramo, {}).expect(400);
    await editar(primerTramo, fase()).expect(200, {
      id_logro_narrativo: primerTramo,
      estado_logro: 'BORRADOR',
      version_logro: '2',
    });
    expect(await activos()).toHaveLength(0);
    const respuesta = {
      id_logro_narrativo: primerTramo,
      estado_logro: 'ACTIVO',
      version_logro: '2',
    };
    const [clave, archivo] = [...objetos.entries()][0];
    objetos.delete(clave);
    await editar(primerTramo, activar).expect(422);
    expect(await activos()).toHaveLength(0);
    objetos.set(clave, {
      ...archivo,
      buffer: Buffer.from('<svg><script/></svg>'),
    });
    await editar(primerTramo, activar).expect(422);
    objetos.set(clave, archivo);
    await editar(primerTramo, activar, 'coordinador').expect(200, respuesta);
    await editar(primerTramo, activar).expect(200, respuesta);
    expect(
      (await get('coordinador', logros + '/' + primerTramo).expect(200)).body,
    ).toMatchObject({
      ...fase(),
      ...respuesta,
      vigente: true,
      url: urlImagen,
    });
    expect(await activos()).toHaveLength(1);
    await post(ruta + '/' + imagen + '/archivar').expect(409);
  });

  it('conserva la imagen elegida y el historial al editar un logro activo', async () => {
    const inicial = (await activos())[0].version.datos.idVersionRecurso;
    await cargar('IMAGEN_ETAPA', {
      id_etapa: 'BROTE',
      texto_alternativo: 'Nuevo brote',
    }).expect(201);
    await post(ruta + '/' + imagen + '/publicar').expect(200);
    await editar(primerTramo, { descripcion_logro: 'Un nuevo camino.' }).expect(
      200,
      {
        id_logro_narrativo: primerTramo,
        estado_logro: 'ACTIVO',
        version_logro: '3',
      },
    );
    expect((await activos())[0].version.datos.idVersionRecurso).toBe(inicial);
    await editar(primerTramo, { recurso_visual_logro: imagen }).expect(200);
    expect((await activos())[0].version.datos.idVersionRecurso).not.toBe(
      inicial,
    );
    await editar(primerTramo, { descripcion_logro: '   ' }).expect(400);
    await editar(primerTramo, {
      condicion_desbloqueo: 'CAPITULO_COMPLETADO',
      id_capitulo: capitulo,
    }).expect(200);
    expect(
      (
        await get('admin', logros + '/' + primerTramo + '/versiones').expect(
          200,
        )
      ).body,
    ).toMatchObject([
      {
        version_logro: '5',
        vigente: true,
        id_fase_narrativa: null,
        id_capitulo: capitulo,
      },
      { version_logro: '4', vigente: false },
      {
        version_logro: '3',
        vigente: false,
        descripcion_logro: 'Un nuevo camino.',
      },
      {
        version_logro: '2',
        vigente: false,
        descripcion_logro: fase().descripcion_logro,
      },
      { version_logro: '1', vigente: false, descripcion_logro: null },
    ]);
  });

  it('serializa las ediciones y revierte un fallo de auditoría sin perder la versión vigente', async () => {
    const cambios = await Promise.all([
      editar(primerTramo, { nombre_logro: 'Primer capítulo' }).expect(200),
      editar(
        primerTramo,
        { descripcion_logro: 'El camino continúa.' },
        'coordinador',
      ).expect(200),
    ]);
    expect(
      cambios
        .map((r) => (r.body as { version_logro: string }).version_logro)
        .sort(),
    ).toEqual(['6', '7']);
    const antes = await get('admin', logros + '/' + primerTramo).expect(200);
    expect(antes.body).toMatchObject({
      nombre_logro: 'Primer capítulo',
      descripcion_logro: 'El camino continúa.',
    });
    const auditoria = jest
      .spyOn(app.get(PrismaAuditoriaAdministrativaAdapter), 'registrarEn')
      .mockRejectedValueOnce(new Error('fallo de prueba'));
    try {
      await editar(primerTramo, { nombre_logro: 'Cambio fallido' }).expect(500);
    } finally {
      auditoria.mockRestore();
    }
    expect(
      (await get('admin', logros + '/' + primerTramo).expect(200)).body,
    ).toEqual(antes.body);
    expect(
      (
        await get('admin', logros + '/' + primerTramo + '/versiones').expect(
          200,
        )
      ).body,
    ).toHaveLength(7);
  });

  it('acepta programa finalizado y retira logros sin alterar el perfil ni desbloquearlos', async () => {
    const final = (
      await crear(
        {
          ...fase(),
          nombre_logro: 'Fin del camino',
          condicion_desbloqueo: 'PROGRAMA_FINALIZADO',
          id_fase_narrativa: null,
          ...activar,
        },
        'coordinador',
      ).expect(201)
    ).body as { id_logro_narrativo: string };
    expect(await activos()).toHaveLength(2);
    await editar(primerTramo, inactivar).expect(200, {
      id_logro_narrativo: primerTramo,
      estado_logro: 'INACTIVO',
      version_logro: '7',
    });
    expect(
      (await get('admin', logros + '?estado_logro=ACTIVO').expect(200)).body,
    ).toMatchObject([final]);
    await editar(final.id_logro_narrativo, inactivar).expect(200);
    expect(await activos()).toEqual([]);
    await post(ruta + '/' + imagen + '/archivar').expect(200);
    await editar(primerTramo, activar).expect(422);
    const perfil = await db.query(
      'SELECT id_etapa,id_capitulo_activo FROM gamificacion.perfil_narrativo WHERE id_usuario=$1',
      [tokens.get('estudiante')!.id],
    );
    expect(perfil.rows).toEqual([
      { id_etapa: 'BROTE', id_capitulo_activo: capitulo },
    ]);
    expect(
      (await db.query('SELECT id_logro FROM gamificacion.logro_usuario')).rows,
    ).toEqual([]);
    const auditoria = await db.query(
      `SELECT detalle->>'accion' AS accion, detalle->>'version' AS version, id_usuario_administrativo
      FROM administrativo.bitacora_auditoria WHERE id_recurso=$1 AND recurso_afectado='LOGRO_NARRATIVO' ORDER BY marca_temporal`,
      [primerTramo],
    );
    expect(auditoria.rows).toHaveLength(9);
    expect(auditoria.rows).toEqual(
      expect.arrayContaining([
        {
          accion: 'CREAR_LOGRO',
          version: '1',
          id_usuario_administrativo: tokens.get('admin')!.id,
        },
        {
          accion: 'ACTIVAR_LOGRO',
          version: '2',
          id_usuario_administrativo: tokens.get('coordinador')!.id,
        },
        {
          accion: 'INACTIVAR_LOGRO',
          version: '7',
          id_usuario_administrativo: tokens.get('admin')!.id,
        },
      ]),
    );
  });
});
