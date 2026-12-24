import { instalarFiltroGlobalDeBrisa } from '../support/excepciones-http';
import {
  type ExecutionContext,
  type INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { setTimeout as pausa } from 'node:timers/promises';
import { Client } from 'pg';
import request from 'supertest';
import type { Server } from 'node:http';
import { AppModule } from '../../src/app.module';
import { RegistroNarrativoPort } from '../../src/modules/gamificacion/application/ports/registro-narrativo.port';
import { TipoEventoNarrativo } from '../../src/modules/gamificacion/domain/enums/tipo-evento-narrativo.enum';
import { CsrfSessionGuard } from '../../src/modules/usuarios/presentation/guards/csrf-session.guard';
import { SessionAuthGuard } from '../../src/modules/usuarios/presentation/guards/session-auth.guard';

// Requiere una base PostgreSQL local, desechable y ya migrada.
const url = process.env.GAMIFICACION_TEST_DATABASE_URL;
const conPostgres = url ? describe : describe.skip;

jest.setTimeout(60_000);

conPostgres('HU-02 de M-06: bitácora narrativa (RF-119)', () => {
  let app: INestApplication<Server>;
  let db: Client;
  let registro: RegistroNarrativoPort;
  const ids = {
    estudiante: randomUUID(),
    coordinador: randomUUID(),
    administrativo: randomUUID(),
  };
  const sesiones: Record<string, string> = {};
  let codigo: string;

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
    await db.query(
      'INSERT INTO gamificacion.perfil_narrativo (id_usuario) VALUES ($1)',
      [ids.estudiante],
    );
    const { rows } = await db.query<{ codigo: string }>(
      'SELECT administrativo.fn_obtener_codigo_participante($1) AS codigo',
      [ids.estudiante],
    );
    codigo = rows[0].codigo;

    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(CsrfSessionGuard)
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
    registro = app.get(RegistroNarrativoPort, { strict: false });
  });

  afterAll(async () => {
    await app?.close();
    await db?.end();
  });

  const guardados = async (idEvento: string): Promise<number> => {
    const { rows } = await db.query<{ total: number }>(
      'SELECT count(*)::int AS total FROM gamificacion.bitacora WHERE id_registro = $1',
      [idEvento],
    );
    return rows[0].total;
  };

  const esperarGuardado = async (idEvento: string) => {
    for (let i = 0; i < 100 && (await guardados(idEvento)) === 0; i++) {
      await pausa(100);
    }
    expect(await guardados(idEvento)).toBe(1);
  };

  const avance = (idEvento: string, hora: string) => ({
    id_evento: idEvento,
    tipo_evento: TipoEventoNarrativo.AVANCE_CAPITULO,
    id_usuario: ids.estudiante,
    id_recurso_narrativo: randomUUID(),
    estado_nuevo: { fase: 'INICIO' },
    marca_temporal: `2026-12-19T${hora}:00.000Z`,
  });

  const historial = (query = '', usuario = 'coordinador') =>
    request(app.getHttpServer())
      .get(`/admin/participantes/${codigo}/historial-narrativo${query}`)
      .set('x-test-user', usuario);

  const primero = randomUUID();
  const segundo = randomUUID();

  it('guarda el evento y no lo duplica si llega dos veces', async () => {
    await registro.registrar(avance(primero, '10:00'));
    await esperarGuardado(primero);
    await registro.registrar(avance(primero, '10:00'));
    await pausa(300);

    expect(await guardados(primero)).toBe(1);
  });

  it('con el almacenamiento caído no falla y lo guarda al recuperarse', async () => {
    await db.query(
      'ALTER TABLE gamificacion.bitacora RENAME TO bitacora_caida',
    );
    try {
      await registro.registrar(avance(segundo, '11:00'));
      await pausa(1500);
    } finally {
      await db.query(
        'ALTER TABLE gamificacion.bitacora_caida RENAME TO bitacora',
      );
    }

    await esperarGuardado(segundo);
  });

  it('no permite cambiar ni borrar lo registrado', async () => {
    for (const sql of [
      'UPDATE gamificacion.bitacora SET id_sesion = NULL',
      'DELETE FROM gamificacion.bitacora',
      'TRUNCATE gamificacion.bitacora',
    ]) {
      await expect(db.query(sql)).rejects.toMatchObject({ code: 'GM403' });
    }
  });

  it('el coordinador ve el historial, sin identificadores personales', async () => {
    await historial()
      .expect(200)
      .expect(({ body, text }) => {
        expect(body).toMatchObject({
          codigo_participante: codigo,
          total: 2,
          registros: [{ id_evento: segundo }, { id_evento: primero }],
        });
        expect(text).not.toContain(ids.estudiante);
      });
  });

  it('deja auditada la consulta del historial', async () => {
    const { rows } = await db.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM administrativo.bitacora_auditoria
       WHERE accion::text = 'CONSULTA_PARTICIPANTE' AND id_usuario_administrativo = $1`,
      [ids.coordinador],
    );
    expect(rows[0].total).toBeGreaterThan(0);
  });

  it('filtra por tipo y fechas, y pagina', async () => {
    await historial('?tipo_evento=CAMBIO_ETAPA')
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ total: 0 }));
    await historial('?hasta=2026-12-19T10:30:00.000Z')
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          total: 1,
          registros: [{ id_evento: primero }],
        }),
      );
    await historial('?offset=1&limit=1')
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          total: 2,
          registros: [{ id_evento: primero }],
        }),
      );
  });

  it('muestra los cambios de Brisa aparte', async () => {
    const id = randomUUID();
    await registro.registrar({
      id_evento: id,
      tipo_evento: TipoEventoNarrativo.GESTION_RECURSO_BRISA,
      id_usuario: ids.administrativo,
      id_recurso_narrativo: randomUUID(),
      estado_nuevo: { estado_recurso: 'PUBLICADO', version: 1 },
      marca_temporal: '2026-12-19T12:00:00.000Z',
    });
    await esperarGuardado(id);

    await request(app.getHttpServer())
      .get('/admin/narrativa/brisa/historial')
      .set('x-test-user', 'administrativo')
      .expect(200)
      .expect(({ text }) => expect(text).toContain(id));
  });

  it('el estudiante no accede', async () => {
    await historial('', 'estudiante').expect(403);
  });

  it('POR_PERMISO: el administrativo sin permiso recibe 403 y queda auditado', async () => {
    const cambiar = (modalidad: string) =>
      request(app.getHttpServer())
        .put('/admin/configuracion/acceso-individual')
        .set('x-test-user', 'coordinador')
        .send({ modalidad })
        .expect(200);
    await cambiar('POR_PERMISO');

    await historial('', 'administrativo').expect(403);

    const { rows } = await db.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM administrativo.bitacora_auditoria
       WHERE accion::text = 'INTENTO_ACCESO_NO_AUTORIZADO'
         AND id_usuario_administrativo = $1`,
      [ids.administrativo],
    );
    expect(rows[0].total).toBeGreaterThan(0);
    await cambiar('ABIERTA');
  });
});
