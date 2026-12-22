import { INestApplication, ValidationPipe } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import { Client } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types';
import { InformacionTemporalUsuarioRepository } from '../../src/modules/cronograma/domain/repositories/informacion-temporal-usuario.repository';
import { CronogramaModule } from '../../src/modules/cronograma/cronograma.module';
import { instalarFiltroGlobalDeBrisa } from '../support/excepciones-http';

// Ejecutar con una base PostgreSQL local, desechable y migrada (mismo criterio que
// historia-unidad-rf09-rf20.e2e-spec.ts). Nunca contra Neon.
const url = process.env.CRONOGRAMA_HISTORIA_TEST_DATABASE_URL;
const conPostgres = url ? describe : describe.skip;

conPostgres(
  'RF-09/RF-20: tiene_historia en el servicio interno de M-04 (consumo de M-06)',
  () => {
    const apiKey = 'api-key-gamif-de-prueba-de-32-bytes-minimo';
    const hashPrevio = process.env.INTERNAL_MODULE_API_KEY_HASH_GAMIF;
    const urlPrevia = process.env.DATABASE_URL;
    const cronograma = randomUUID();
    const unidadConHistoria = randomUUID();
    const unidadSinHistoria = randomUUID();
    const contenidoConHistoria = randomUUID();
    const contenidoSinHistoria = randomUUID();
    const estudiante = randomUUID();
    const fecha = (dias: number) =>
      new Date(Date.now() + dias * 86400000).toISOString().slice(0, 10);
    // El estudiante empieza el día 30; la unidad 1 va del 30 al 36 y la 2 del 37 al 43.
    const consultaUnidadConHistoria = `${fecha(33)}T12:00:00.000Z`;
    const consultaUnidadSinHistoria = `${fecha(40)}T12:00:00.000Z`;
    let app: INestApplication<App>;
    let db: Client;

    beforeAll(async () => {
      process.env.DATABASE_URL = url;
      process.env.INTERNAL_MODULE_API_KEY_HASH_GAMIF = createHash('sha256')
        .update(apiKey)
        .digest('hex');
      db = new Client({ connectionString: url });
      await db.connect();

      await db.query(
        'INSERT INTO cronograma.cronogramas (id_cronograma, nombre_cronograma) VALUES ($1, $2)',
        [cronograma, `Historia M06 ${cronograma}`],
      );
      await db.query(
        `INSERT INTO cronograma.unidades_temporales
         (id_unidad_temporal, id_cronograma, nombre_unidad, orden_unidad, fecha_inicio, fecha_fin, tiene_historia)
         VALUES ($1,$2,'Semana con historia',1,$3,$4,true),
                ($5,$2,'Semana sin historia',2,$6,$7,false)`,
        [
          unidadConHistoria,
          cronograma,
          fecha(30),
          fecha(36),
          unidadSinHistoria,
          fecha(37),
          fecha(43),
        ],
      );
      for (const [contenido, unidad, inicio, fin, nombre] of [
        [
          contenidoConHistoria,
          unidadConHistoria,
          fecha(30),
          fecha(37),
          'Contenido con historia',
        ],
        [
          contenidoSinHistoria,
          unidadSinHistoria,
          fecha(37),
          fecha(44),
          'Contenido sin historia',
        ],
      ]) {
        await db.query(
          "INSERT INTO cronograma.contenidos (id_contenido, nombre_contenido, tipo_contenido) VALUES ($1,$2,'INFORMATIVO')",
          [contenido, nombre],
        );
        await db.query(
          `INSERT INTO cronograma.contenidos_cronograma
           (id_contenido, id_unidad_temporal, orden_contenido, fecha_inicio_disponibilidad, fecha_fin_disponibilidad)
           VALUES ($1,$2,1,$3::timestamptz,$4::timestamptz)`,
          [contenido, unidad, `${inicio}T00:00:00Z`, `${fin}T00:00:00Z`],
        );
      }
      await db.query(
        "UPDATE cronograma.cronogramas SET estado = 'ACTIVO', fecha_activacion = now() WHERE id_cronograma = $1",
        [cronograma],
      );
      await db.query(
        'INSERT INTO usuario.usuarios (id_usuario, correo_electronico, contrasena_hash) VALUES ($1,$2,$3)',
        [estudiante, `${estudiante}@example.test`, 'x'],
      );
      await db.query(
        `INSERT INTO cronograma.cronogramas_usuario
         (id_usuario, id_cronograma, fecha_inicio_usuario, fecha_inicio_programa)
         VALUES ($1,$2,$3::timestamptz,$3::timestamptz)`,
        [estudiante, cronograma, `${fecha(30)}T00:00:00Z`],
      );

      const modulo = await Test.createTestingModule({
        imports: [
          EventEmitterModule.forRoot({ global: true }),
          CronogramaModule,
        ],
      }).compile();
      app = modulo.createNestApplication();
      instalarFiltroGlobalDeBrisa(app);
      app.useGlobalPipes(
        new ValidationPipe({
          transform: true,
          whitelist: true,
          forbidNonWhitelisted: true,
        }),
      );
      await app.init();
    }, 30000);

    afterAll(async () => {
      if (app) await app.close();
      if (db) {
        await db.query('DELETE FROM usuario.usuarios WHERE id_usuario = $1', [
          estudiante,
        ]);
        await db.query(
          'DELETE FROM cronograma.cronogramas WHERE id_cronograma = $1',
          [cronograma],
        );
        await db.query(
          'DELETE FROM cronograma.contenidos WHERE id_contenido = ANY($1::uuid[])',
          [[contenidoConHistoria, contenidoSinHistoria]],
        );
        await db.end();
      }
      if (hashPrevio === undefined)
        delete process.env.INTERNAL_MODULE_API_KEY_HASH_GAMIF;
      else process.env.INTERNAL_MODULE_API_KEY_HASH_GAMIF = hashPrevio;
      if (urlPrevia === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = urlPrevia;
    });

    const consultarComoGamif = (fechaConsulta: string) =>
      request(app.getHttpServer())
        .get(`/cronograma/interno/usuarios/${estudiante}/contenidos-vigentes`)
        .query({ fecha_consulta: fechaConsulta })
        .set('X-Module-Code', 'GAMIF')
        .set('Authorization', `Bearer ${apiKey}`);

    it('entrega tiene_historia = true para los contenidos de una unidad con historia', async () => {
      const respuesta = await consultarComoGamif(consultaUnidadConHistoria)
        .expect(200)
        .expect('Cache-Control', 'no-store');

      expect(respuesta.body).toHaveLength(1);
      expect(respuesta.body[0]).toMatchObject({
        id_contenido: contenidoConHistoria,
        id_unidad_temporal: unidadConHistoria,
        tiene_historia: true,
      });
    });

    it('entrega tiene_historia = false para los contenidos de una unidad sin historia', async () => {
      const respuesta = await consultarComoGamif(
        consultaUnidadSinHistoria,
      ).expect(200);

      expect(respuesta.body).toHaveLength(1);
      expect(respuesta.body[0]).toMatchObject({
        id_contenido: contenidoSinHistoria,
        id_unidad_temporal: unidadSinHistoria,
        tiene_historia: false,
      });
    });

    it('refleja la marca vigente de la unidad en cada consulta, sin depender de capítulos de M-06', async () => {
      await db.query(
        'UPDATE cronograma.unidades_temporales SET tiene_historia = true WHERE id_unidad_temporal = $1',
        [unidadSinHistoria],
      );
      const marcada = await consultarComoGamif(
        consultaUnidadSinHistoria,
      ).expect(200);
      expect(marcada.body[0].tiene_historia).toBe(true);

      await db.query(
        'UPDATE cronograma.unidades_temporales SET tiene_historia = false WHERE id_unidad_temporal = $1',
        [unidadSinHistoria],
      );
      const desmarcada = await consultarComoGamif(
        consultaUnidadSinHistoria,
      ).expect(200);
      expect(desmarcada.body[0].tiene_historia).toBe(false);
      expect(
        (
          await db.query(
            'SELECT count(*)::int AS total FROM gamificacion.mapeo WHERE id_unidad_temporal = ANY($1::uuid[])',
            [[unidadConHistoria, unidadSinHistoria]],
          )
        ).rows[0].total,
      ).toBe(0);
    });

    it('la información temporal del estudiante trae la misma marca en sus contenidos vigentes', async () => {
      const repositorio = app.get(InformacionTemporalUsuarioRepository);

      const conHistoria = await repositorio.consultar(
        estudiante,
        new Date(consultaUnidadConHistoria),
      );
      const sinHistoria = await repositorio.consultar(
        estudiante,
        new Date(consultaUnidadSinHistoria),
      );

      expect(
        conHistoria.contenidosVigentes.map((c) => c.tieneHistoria),
      ).toEqual([true]);
      expect(
        sinHistoria.contenidosVigentes.map((c) => c.tieneHistoria),
      ).toEqual([false]);
    });

    it('sigue rechazando a un módulo no autorizado o con otra clave', async () => {
      await request(app.getHttpServer())
        .get(`/cronograma/interno/usuarios/${estudiante}/contenidos-vigentes`)
        .set('X-Module-Code', 'DIARIO')
        .set('Authorization', `Bearer ${apiKey}`)
        .expect(403);
      await request(app.getHttpServer())
        .get(`/cronograma/interno/usuarios/${estudiante}/contenidos-vigentes`)
        .set('X-Module-Code', 'GAMIF')
        .set('Authorization', `Bearer ${'x'.repeat(40)}`)
        .expect(403);
    });
  },
);
