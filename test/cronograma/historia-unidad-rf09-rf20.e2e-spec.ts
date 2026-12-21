import { ExecutionContext, INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types';
import { CronogramaModule } from '../../src/modules/cronograma/cronograma.module';
import { SessionAuthGuard } from '../../src/modules/usuarios/presentation/guards/session-auth.guard';
import { SessionTokenHasher } from '../../src/modules/usuarios/application/ports/session-token-hasher';
import { instalarFiltroGlobalDeBrisa } from '../support/excepciones-http';

// Ejecutar con una base PostgreSQL local, desechable y migrada.
const url = process.env.CRONOGRAMA_HISTORIA_TEST_DATABASE_URL;
const conPostgres = url ? describe : describe.skip;

conPostgres('RF-09/RF-20: marca de historia por HTTP y PostgreSQL', () => {
  let app: INestApplication<App>;
  let db: Client;
  const cronograma = randomUUID();
  const estudiante = randomUUID();
  const fecha = (dias: number) => new Date(Date.now() + dias * 86400000).toISOString().slice(0, 10);
  const endpoint = (id: string) => `/v1/m04/unidades/${id}`;
  const anteriorUrl = process.env.DATABASE_URL;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    db = new Client({ connectionString: url });
    await db.connect();
    await db.query('INSERT INTO cronograma.cronogramas (id_cronograma, nombre_cronograma) VALUES ($1, $2)', [cronograma, `Historia ${cronograma}`]);
    const modulo = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot({ global: true }), CronogramaModule],
    })
      .overrideProvider(SessionTokenHasher)
      .useValue({ compare: (valor: string, hash: string) => valor === hash })
      .overrideGuard(SessionAuthGuard)
      .useValue({ canActivate: (context: ExecutionContext) => {
        const req = context.switchToHttp().getRequest();
        if (!req.headers['x-test-role']) throw new UnauthorizedException();
        req.autenticacion = {
          usuario: { id_usuario: estudiante, rol: req.headers['x-test-role'] },
          sesion: { alcance_sesion: req.headers['x-test-scope'] ?? 'COMPLETA', csrf_token_hash: 'fixture-csrf' },
        };
        return true;
      } })
      .compile();
    app = modulo.createNestApplication();
    instalarFiltroGlobalDeBrisa(app);
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
    await app.init();
  }, 30000);

  afterAll(async () => {
    if (app) await app.close();
    if (db) {
      await db.query('DELETE FROM usuario.usuarios WHERE id_usuario = $1', [estudiante]);
      await db.query('DELETE FROM cronograma.cronogramas WHERE id_cronograma = $1', [cronograma]);
      await db.end();
    }
    if (anteriorUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = anteriorUrl;
  });

  const admin = (solicitud: request.Test) => solicitud.set('x-test-role', 'ADMINISTRATIVO').set('x-csrf-token', 'fixture-csrf');
  const marcar = (id: string, valor: unknown) => admin(request(app.getHttpServer()).patch(endpoint(id))).send({ tiene_historia: valor });
  const crear = (nombre: string, inicio: number, fin: number, marca?: boolean) =>
    admin(request(app.getHttpServer()).post('/cronograma/crear/unidad-temporal')).send({
      id_cronograma: cronograma, nombre, fecha_inicio: fecha(inicio), fecha_fin: fecha(fin),
      ...(marca === undefined ? {} : { tiene_historia: marca }),
    });
  const consultarMarca = async (id: string) => (await db.query('SELECT tiene_historia FROM cronograma.unidades_temporales WHERE id_unidad_temporal = $1', [id])).rows[0].tiene_historia;

  it('crea con falso por defecto o con true, lista e incluye el id guardado; permite marcar, desmarcar y editar sin capítulo', async () => {
    const primera = await crear('Semana 1', 30, 36).expect(201);
    const segunda = await crear('Semana 2', 37, 43, true).expect(201);
    const id = primera.body.id_unidad_temporal;
    const idSegunda = segunda.body.id_unidad_temporal;
    expect(primera.body).toMatchObject({ nombre_unidad: 'Semana 1', tiene_historia: false });
    expect(await consultarMarca(id)).toBe(false);
    expect(await consultarMarca(idSegunda)).toBe(true);
    await marcar(id, true).expect(200).expect({ id_unidad_temporal: id, nombre_unidad: 'Semana 1', tiene_historia: true });
    await admin(request(app.getHttpServer()).patch('/cronograma/actualizar-unidad-temporal')).send({ idUnidadTemporal: id, nombre: 'Semana editada' }).expect(200);
    expect(await consultarMarca(id)).toBe(true);
    await admin(request(app.getHttpServer()).patch('/cronograma/actualizar-unidad-temporal')).send({ idUnidadTemporal: id, tiene_historia: false, nombre: 'Semana actualizada' }).expect(200);
    expect(await consultarMarca(id)).toBe(false);
    const listado = await admin(request(app.getHttpServer()).get(`/cronograma/obtener-unidades-temporales/${cronograma}`)).expect(200);
    expect(listado.body).toEqual(expect.arrayContaining([
      expect.objectContaining({ idUnidadTemporal: id, tiene_historia: false, nombreUnidadTemporal: 'Semana actualizada' }),
      expect.objectContaining({ idUnidadTemporal: idSegunda, tiene_historia: true }),
    ]));
    await db.query("UPDATE cronograma.cronogramas SET estado = 'ACTIVO', fecha_activacion = now() WHERE id_cronograma = $1", [cronograma]);
    await marcar(id, true).expect(200);
    expect(await consultarMarca(id)).toBe(true);
    expect((await db.query('SELECT count(*)::int AS total FROM gamificacion.mapeo WHERE id_unidad_temporal = $1', [id])).rows[0].total).toBe(0);
    await marcar(id, false).expect(200);
    await marcar(id, false).expect(200);
  });

  it('protege unidades activas, finalizadas y utilizadas; rechaza solicitudes inválidas o no autorizadas', async () => {
    const insertar = async (orden: number, inicio: number, fin: number, usada: boolean) => {
      const id = randomUUID();
      await db.query(`INSERT INTO cronograma.unidades_temporales
        (id_unidad_temporal,id_cronograma,nombre_unidad,orden_unidad,fecha_inicio,fecha_fin,utilizada_por_usuarios)
        VALUES ($1,$2,$3,$4,$5,$6,$7)`, [id, cronograma, `Unidad ${orden}`, orden, fecha(inicio), fecha(fin), usada]);
      return id;
    };
    const activa = await insertar(3, -2, 2, false);
    const finalizada = await insertar(4, -12, -6, false);
    const usada = await insertar(5, 60, 66, true);
    const futura = await insertar(6, 67, 73, false);
    await marcar(activa, true).expect(403);
    await marcar(finalizada, true).expect(403);
    await marcar(usada, true).expect(409);
    await marcar(randomUUID(), true).expect(404);
    await marcar('invalido', true).expect(400);
    await marcar(futura, 'true').expect(400);
    await marcar(futura, null).expect(400);
    await admin(request(app.getHttpServer()).patch(endpoint(futura))).send({}).expect(400);
    await request(app.getHttpServer()).patch(endpoint(futura)).send({ tiene_historia: true }).expect(401);
    await request(app.getHttpServer()).patch(endpoint(futura)).set('x-test-role', 'ESTUDIANTE').set('x-csrf-token', 'fixture-csrf').send({ tiene_historia: true }).expect(403);
    await request(app.getHttpServer()).patch(endpoint(futura)).set('x-test-role', 'ADMINISTRATIVO').send({ tiene_historia: true }).expect(403);
    await admin(request(app.getHttpServer()).patch(endpoint(futura))).set('x-test-scope', 'LIMITADA').send({ tiene_historia: true }).expect(403);
    for (const id of [activa, finalizada, usada, futura]) expect(await consultarMarca(id)).toBe(false);

    // La asignación individual puede haber alcanzado una unidad de fechas futuras.
    await db.query('INSERT INTO usuario.usuarios (id_usuario,correo_electronico,contrasena_hash) VALUES ($1,$2,$3)', [estudiante, `${estudiante}@example.test`, 'x']);
    await db.query(`INSERT INTO cronograma.cronogramas_usuario (id_usuario,id_cronograma,fecha_inicio_usuario,fecha_inicio_programa)
      VALUES ($1,$2,now() - interval '100 days',now() - interval '100 days')`, [estudiante, cronograma]);
    await marcar(futura, true).expect(409);
    expect(await consultarMarca(futura)).toBe(false);
    await db.query("UPDATE cronograma.cronogramas_usuario SET fecha_inicio_usuario = now() + interval '100 days' WHERE id_usuario = $1", [estudiante]);
    await marcar(futura, true).expect(409);
    expect((await db.query('SELECT utilizada_por_usuarios FROM cronograma.unidades_temporales WHERE id_unidad_temporal = $1', [futura])).rows[0].utilizada_por_usuarios).toBe(true);
  });
});
