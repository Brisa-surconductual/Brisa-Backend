import { instalarFiltroGlobalDeBrisa } from '../support/excepciones-http';
import {
  type ExecutionContext,
  type INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import request from 'supertest';
import type { Server } from 'node:http';
import { AppModule } from '../../src/app.module';
import { CsrfSessionGuard } from '../../src/modules/usuarios/presentation/guards/csrf-session.guard';
import { SessionAuthGuard } from '../../src/modules/usuarios/presentation/guards/session-auth.guard';

// Requiere una base PostgreSQL local, desechable y ya migrada.
const url = process.env.GAMIFICACION_TEST_DATABASE_URL;
const conPostgres = url ? describe : describe.skip;

jest.setTimeout(60_000);

// Borra la estructura: nunca contra una base que no sea local.
if (url && !/@(127\.0\.0\.1|localhost)[:/]/u.test(url)) {
  throw new Error('La prueba de RF-105 solo corre contra una base local.');
}

conPostgres('HU-03 de M-06: estructura de la historia (RF-105)', () => {
  let app: INestApplication<Server>;
  let db: Client;
  const ids = {
    estudiante: randomUUID(),
    coordinador: randomUUID(),
    administrativo: randomUUID(),
  };
  const sesiones: Record<string, string> = {};

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    delete process.env.AUDITORIA_REDIS_URL;
    db = new Client({ connectionString: url });
    await db.connect();

    for (const [nombre, id] of Object.entries(ids)) {
      const rol =
        nombre === 'estudiante'
          ? 'ESTUDIANTE'
          : nombre === 'coordinador'
            ? 'COORDINADOR_PSI'
            : 'ADMINISTRATIVO';
      await db.query(
        `INSERT INTO usuario.usuarios (id_usuario, correo_electronico, contrasena_hash, rol)
         VALUES ($1, $2, 'x', $3)`,
        [id, `${id}@prueba.local`, rol],
      );
      sesiones[nombre] = randomUUID();
      await db.query(
        'INSERT INTO usuario.sesiones (id_sesion, id_usuario) VALUES ($1, $2)',
        [sesiones[nombre], id],
      );
    }
    // La estructura es global: la prueba parte de una base sin capítulos.
    await db.query('DELETE FROM gamificacion.mapeo');
    await db.query('DELETE FROM gamificacion.capitulo');
    await db.query(
      'UPDATE cronograma.unidades_temporales SET tiene_historia = false',
    );

    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CsrfSessionGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(SessionAuthGuard)
      .useValue({
        canActivate: (contexto: ExecutionContext) => {
          const req = contexto.switchToHttp().getRequest<{
            headers: Record<string, string>;
            autenticacion?: unknown;
          }>();
          const nombre = req.headers['x-test-user'] as keyof typeof ids;
          req.autenticacion = {
            usuario: {
              id_usuario: ids[nombre],
              rol:
                nombre === 'estudiante'
                  ? 'ESTUDIANTE'
                  : nombre === 'coordinador'
                    ? 'COORDINADOR_PSI'
                    : 'ADMINISTRATIVO',
            },
            sesion: {
              id_sesion: sesiones[nombre],
              alcance_sesion: 'COMPLETA',
            },
          };
          return true;
        },
      })
      .compile();
    app = modulo.createNestApplication<INestApplication<Server>>();
    instalarFiltroGlobalDeBrisa(app);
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
    await db?.end();
  });

  const RUTA = '/admin/narrativa/estructura/capitulos';
  const como = (usuario = 'coordinador') => {
    const http = request(app.getHttpServer());
    return {
      get: (ruta: string) => http.get(ruta).set('x-test-user', usuario),
      post: (ruta: string) => http.post(ruta).set('x-test-user', usuario),
      patch: (ruta: string) => http.patch(ruta).set('x-test-user', usuario),
      put: (ruta: string) => http.put(ruta).set('x-test-user', usuario),
      delete: (ruta: string) => http.delete(ruta).set('x-test-user', usuario),
    };
  };
  const crear = (orden: number, fase = 'INICIO') =>
    como().post(RUTA).send({ id_fase: fase, orden_capitulo: orden });

  interface Capitulo {
    id_capitulo: string;
    orden_capitulo: number;
    estado_estructura: string;
  }
  const inicio = async (): Promise<Capitulo[]> => {
    const respuesta = await como('administrativo').get(RUTA).expect(200);
    return (respuesta.body as { fases: { capitulos: Capitulo[] }[] }).fases[0]
      .capitulos;
  };

  let primero: string;
  let segundo: string;
  let cronograma: string;

  it('sin unidades con historia no crea capítulos (422)', async () => {
    await crear(1).expect(422);
  });

  it('con una unidad marcada crea, y el orden repetido es 409', async () => {
    const { rows } = await db.query<{ id_cronograma: string }>(
      `INSERT INTO cronograma.cronogramas (nombre_cronograma)
       VALUES ('RF-105') RETURNING id_cronograma`,
    );
    cronograma = rows[0].id_cronograma;
    await db.query(
      `INSERT INTO cronograma.unidades_temporales
         (id_cronograma, nombre_unidad, orden_unidad, fecha_inicio, fecha_fin, tiene_historia)
       VALUES ($1, 'Semana 1', 1, '2027-01-04', '2027-01-10', true)`,
      [cronograma],
    );

    primero = ((await crear(1).expect(201)).body as Capitulo).id_capitulo;
    segundo = ((await crear(2).expect(201)).body as Capitulo).id_capitulo;
    const duplicado = await crear(1).expect(409);
    expect(duplicado.body).toMatchObject({
      message:
        'Ya existe un capítulo con ese orden dentro de la fase seleccionada.',
    });
  });

  it('reordena la fase completa', async () => {
    await como()
      .put('/admin/narrativa/estructura/fases/INICIO/orden')
      .send({ capitulos: [segundo, primero] })
      .expect(200);

    expect((await inicio()).map((c) => c.id_capitulo)).toEqual([
      segundo,
      primero,
    ]);
    await como()
      .put('/admin/narrativa/estructura/fases/INICIO/orden')
      .send({ capitulos: [primero] })
      .expect(422);
  });

  it('dos reordenamientos a la vez no se bloquean entre sí', async () => {
    const orden = (ids: string[]) =>
      como()
        .put('/admin/narrativa/estructura/fases/INICIO/orden')
        .send({ capitulos: ids });
    const estados: number[] = [];
    for (let i = 0; i < 15; i++) {
      const par = await Promise.all([
        orden([primero, segundo]),
        orden([segundo, primero]),
      ]);
      estados.push(...par.map((r) => r.status));
    }
    await orden([segundo, primero]).expect(200);

    expect(new Set(estados)).toEqual(new Set([200]));
  });

  it('PATCH sin cambios es 400', async () => {
    await como().patch(`${RUTA}/${primero}`).send({}).expect(400);
  });

  it('edita y elimina un capítulo libre', async () => {
    const tercero = ((await crear(3).expect(201)).body as Capitulo).id_capitulo;

    await como()
      .patch(`${RUTA}/${tercero}`)
      .send({ id_fase: 'CIERRE', orden_capitulo: 1 })
      .expect(200);
    await como().delete(`${RUTA}/${tercero}`).expect(204);
    await como().delete(`${RUTA}/${tercero}`).expect(404);
  });

  it('asignado a un cronograma sin publicar: se edita pero no se elimina', async () => {
    await db.query(
      `INSERT INTO gamificacion.mapeo (id_unidad_temporal, id_capitulo)
       SELECT id_unidad_temporal, $2 FROM cronograma.unidades_temporales
       WHERE id_cronograma = $1`,
      [cronograma, primero],
    );

    await como()
      .patch(`${RUTA}/${primero}`)
      .send({ orden_capitulo: 5 })
      .expect(200);
    await como().delete(`${RUTA}/${primero}`).expect(409);
  });

  it('con el cronograma publicado queda bloqueado (409)', async () => {
    await db.query(
      `UPDATE cronograma.cronogramas SET estado = 'ACTIVO', fecha_activacion = now()
       WHERE id_cronograma = $1`,
      [cronograma],
    );
    try {
      expect(
        (await inicio()).find((c) => c.id_capitulo === primero)
          ?.estado_estructura,
      ).toBe('BLOQUEADO_PARA_EDICION');
      await como()
        .patch(`${RUTA}/${primero}`)
        .send({ orden_capitulo: 9 })
        .expect(409);
      await como()
        .put('/admin/narrativa/estructura/fases/INICIO/orden')
        .send({ capitulos: [primero, segundo] })
        .expect(409);
    } finally {
      await db.query(
        `UPDATE cronograma.cronogramas SET estado = 'INACTIVO'
         WHERE id_cronograma = $1`,
        [cronograma],
      );
    }
  });

  it('un estudiante no entra (403)', async () => {
    const respuesta = await como('estudiante').get(RUTA).expect(403);
    expect(respuesta.body).toMatchObject({
      message:
        'No tiene permisos para modificar la arquitectura narrativa del módulo.',
    });
  });

  it.each([
    { id_fase: 'EPILOGO', orden_capitulo: 1 },
    { id_fase: 'INICIO', orden_capitulo: 0 },
    { id_fase: 'INICIO', orden_capitulo: 1, siguiente: 'x' },
  ])('400 con %o', async (cuerpo) => {
    await como().post(RUTA).send(cuerpo).expect(400);
  });
});
