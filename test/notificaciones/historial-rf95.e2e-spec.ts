import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import * as dotenv from 'dotenv';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../../prisma/prisma.service';
import { RegistrarNotificacionHistorialUseCase } from '../../src/modules/notificaciones/application/use-cases/registrar-notificacion-historial.use-case';
import { NotificacionesModule } from '../../src/modules/notificaciones/notificaciones.module';
import { DatosAvisoNuevoEstudiantePort } from '../../src/modules/notificaciones/application/ports/datos-aviso-nuevo-estudiante.port';
import { RegistroCompletadoPort } from '../../src/modules/usuarios/application/ports/registro-completado.port';
import { idEventoRegistro } from '../../src/modules/usuarios/application/services/id-evento-registro';
import { crearActorConSesion } from '../administrativo/fixtures/actor-con-sesion';

// web-push 4 es ESM puro y jest no lo carga; aquí no se envía nada.
jest.mock('web-push', () => ({
  setVapidDetails: jest.fn(),
  sendNotification: jest.fn(),
}));

/**
 * RF-95, integración con la BD de desarrollo (brisa_dev) o brisa_rf95_scratch local.
 * Solo corre con RF95_E2E_REAL_DB=1. Crea usuarios con correo @example.invalid
 * y al terminar los borra (el historial se va con ellos por ON DELETE CASCADE).
 * El equipo se simula con usuarios de prueba: nunca se avisa al equipo real.
 */
dotenv.config({ path: './config/.env' });
const habilitada = process.env.RF95_E2E_REAL_DB === '1';
const conBd = habilitada ? describe : describe.skip;

type Actor = Awaited<ReturnType<typeof crearActorConSesion>>;
type FilaHistorial = {
  id_notificacion: string;
  id_usuario: string;
  id_evento: string;
  leida_en: Date | null;
  estado_entrega: string;
};

conBd('RF-95: historial de notificaciones (BD de desarrollo)', () => {
  jest.setTimeout(120_000);
  let app: INestApplication;
  let prisma: PrismaService;
  let prismaPermisos: PrismaService;
  let a: Actor;
  let b: Actor;
  const equipo: { actor: Actor; rol: 'ADMINISTRATIVO' | 'COORDINADOR_PSI' }[] =
    [];
  const ids: string[] = [];

  const http = () =>
    request(app.getHttpServer() as Parameters<typeof request>[0]);
  const listar = (actor: Actor, query = '') =>
    http()
      .get('/notificaciones/historial' + query)
      .set('Cookie', actor.cookie);
  const leer = (actor: Actor, id: string) =>
    http()
      .post(`/notificaciones/historial/${id}/leida`)
      .set('Cookie', actor.cookie)
      .set('X-CSRF-Token', actor.csrf);

  const filas = (idUsuario: string, evento?: string) =>
    prisma.$queryRawUnsafe<FilaHistorial[]>(
      `SELECT id_notificacion, id_usuario, id_evento, leida_en, estado_entrega::text AS estado_entrega
         FROM notificaciones.historial
        WHERE id_usuario = $1::uuid AND ($2::text IS NULL OR evento = $2)`,
      idUsuario,
      evento ?? null,
    );

  const registrar = (
    idUsuario: string,
    idEvento: string,
    extra: Partial<
      Parameters<RegistrarNotificacionHistorialUseCase['execute']>[0]
    > = {},
  ) =>
    app.get(RegistrarNotificacionHistorialUseCase).execute({
      idNotificacion: randomUUID(),
      idUsuario,
      rolDestinatario: 'ESTUDIANTE',
      tipoMensaje: 'RECORDATORIO_USO',
      idMensaje: null,
      texto: 'Tu diario te espera.',
      evento: 'INACTIVIDAD_DIARIA',
      idEvento,
      destino: 'DIARIO',
      estadoEntrega: 'PENDIENTE',
      causa: null,
      ...extra,
    });

  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL ?? 'postgres://invalida');
    const local =
      url.hostname === '127.0.0.1' && url.pathname === '/brisa_rf95_scratch';
    if (url.pathname !== '/brisa_dev' && !local) {
      throw new Error(
        'Esta prueba requiere brisa_dev o brisa_rf95_scratch local.',
      );
    }
    prisma = new PrismaService();
    prismaPermisos = prisma;
    if (local) {
      // El propietario local prepara y limpia fixtures, pero la prohibición
      // de DELETE debe comprobarse con el rol de aplicación.
      const original = process.env.DATABASE_URL;
      try {
        url.username = 'brisa_app';
        url.password = '';
        process.env.DATABASE_URL = url.toString();
        prismaPermisos = new PrismaService();
      } finally {
        if (original === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = original;
      }
    }
    const modulo = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot({ global: true }),
        NotificacionesModule,
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .overrideProvider(DatosAvisoNuevoEstudiantePort)
      .useValue({
        obtenerCodigoParticipante: () => Promise.resolve('P-1A2B3C4D'),
        listarDestinatarios: () =>
          Promise.resolve(
            equipo.map((e) => ({ idUsuario: e.actor.id, rol: e.rol })),
          ),
      })
      .compile();
    app = modulo.createNestApplication({ logger: false });
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();

    a = await crearActorConSesion(app, prisma, 'ESTUDIANTE', 'RF-95');
    b = await crearActorConSesion(app, prisma, 'ESTUDIANTE', 'RF-95');
    equipo.push(
      {
        actor: await crearActorConSesion(
          app,
          prisma,
          'ADMINISTRATIVO',
          'RF-95',
        ),
        rol: 'ADMINISTRATIVO',
      },
      {
        actor: await crearActorConSesion(
          app,
          prisma,
          'COORDINADOR_PSI',
          'RF-95',
        ),
        rol: 'COORDINADOR_PSI',
      },
    );
    ids.push(a.id, b.id, ...equipo.map((e) => e.actor.id));
  });

  afterAll(async () => {
    if (prisma && ids.length > 0) {
      // El historial se borra en cascada con el usuario.
      await prisma.$executeRaw`DELETE FROM usuario.sesiones WHERE id_usuario = ANY(${ids}::uuid[])`;
      await prisma.$executeRaw`DELETE FROM usuario.usuarios WHERE id_usuario = ANY(${ids}::uuid[])`;
      await prisma.$executeRaw`DELETE FROM usuario.consentimientos WHERE motivo_invalidacion = 'Prueba RF-95'`;
    }
    await app?.close();
    if (prismaPermisos !== prisma) await prismaPermisos?.$disconnect();
  });

  describe('el usuario A no obtiene datos del B', () => {
    let deA: string[];
    let deB: string[];

    beforeAll(async () => {
      deA = [
        (await registrar(a.id, randomUUID())).notificacion.idNotificacion,
        (await registrar(a.id, randomUUID())).notificacion.idNotificacion,
      ];
      deB = [
        (await registrar(b.id, randomUUID())).notificacion.idNotificacion,
        (await registrar(b.id, randomUUID())).notificacion.idNotificacion,
      ];
    });

    it('lista solo los avisos de la sesión', async () => {
      const r = await listar(a);
      const cuerpo = r.body as {
        items: { id_notificacion: string }[];
        total: number;
      };
      expect(r.status).toBe(200);
      expect(cuerpo.total).toBe(2);
      expect(cuerpo.items.map((i) => i.id_notificacion).sort()).toEqual(
        [...deA].sort(),
      );
      expect(JSON.stringify(cuerpo)).not.toContain(b.id);
      for (const id of deB) expect(JSON.stringify(cuerpo)).not.toContain(id);
    });

    it('no acepta pedir el historial de otro usuario', async () => {
      expect((await listar(a, `?id_usuario=${b.id}`)).status).toBe(400);
    });

    it('A no puede marcar leído un aviso de B y no lo cambia', async () => {
      const r = await leer(a, deB[0]);
      expect(r.status).toBe(404);
      const [fila] = await prisma.$queryRawUnsafe<FilaHistorial[]>(
        `SELECT id_notificacion, id_usuario, id_evento, leida_en, estado_entrega::text AS estado_entrega
           FROM notificaciones.historial WHERE id_notificacion = $1::uuid`,
        deB[0],
      );
      expect(fila.leida_en).toBeNull();
    });

    it('el equipo solo ve sus propios avisos', async () => {
      await app.get(RegistroCompletadoPort).avisarRegistroCompletado({
        id_evento_registro: idEventoRegistro(a.id),
        id_usuario_estudiante: a.id,
        fecha_registro_completo: new Date().toISOString(),
      });

      const [uno, dos] = equipo;
      const r1 = await listar(uno.actor);
      const r2 = await listar(dos.actor);
      const c1 = r1.body as {
        items: { id_notificacion: string; tipo_mensaje: string }[];
        total: number;
      };
      const c2 = r2.body as typeof c1;
      expect(c1.total).toBe(1);
      expect(c2.total).toBe(1);
      expect(c1.items[0].tipo_mensaje).toBe('NUEVO_ESTUDIANTE');
      expect(c1.items[0].id_notificacion).not.toBe(c2.items[0].id_notificacion);
      // El equipo no ve los avisos de los estudiantes.
      expect(JSON.stringify(c1)).not.toContain(deA[0]);
    });
  });

  describe('un evento no se duplica', () => {
    it('registrar dos veces el mismo suceso deja una sola fila', async () => {
      const idEvento = randomUUID();
      const primera = await registrar(a.id, idEvento);
      const segunda = await registrar(a.id, idEvento);
      expect(primera.creada).toBe(true);
      expect(segunda.creada).toBe(false);
      expect(segunda.notificacion.idNotificacion).toBe(
        primera.notificacion.idNotificacion,
      );
      const guardadas = (await filas(a.id, 'INACTIVIDAD_DIARIA')).filter(
        (f) => f.id_evento === idEvento,
      );
      expect(guardadas).toHaveLength(1);
    });

    it('registros concurrentes del mismo suceso dejan una sola fila', async () => {
      const idEvento = randomUUID();
      const resultados = await Promise.all(
        Array.from({ length: 6 }, () => registrar(b.id, idEvento)),
      );
      expect(resultados.filter((r) => r.creada)).toHaveLength(1);
      const guardadas = (await filas(b.id, 'INACTIVIDAD_DIARIA')).filter(
        (f) => f.id_evento === idEvento,
      );
      expect(guardadas).toHaveLength(1);
    });

    it('el mismo suceso en un usuario distinto sí es otra fila', async () => {
      const idEvento = randomUUID();
      await registrar(a.id, idEvento);
      await registrar(b.id, idEvento);
      expect(
        (await filas(a.id)).filter((f) => f.id_evento === idEvento),
      ).toHaveLength(1);
      expect(
        (await filas(b.id)).filter((f) => f.id_evento === idEvento),
      ).toHaveLength(1);
    });

    it('reenviar REGISTRO_COMPLETADO con el mismo idEvento no duplica los avisos del equipo', async () => {
      const estudiante = b.id;
      const idEvento = idEventoRegistro(estudiante);
      const evento = {
        id_evento_registro: idEvento,
        id_usuario_estudiante: estudiante,
        fecha_registro_completo: new Date().toISOString(),
      };
      const emitir = () =>
        app.get(RegistroCompletadoPort).avisarRegistroCompletado(evento);
      await expect(emitir()).resolves.toEqual({ recibido: true });
      await expect(emitir()).resolves.toEqual({ recibido: true });
      for (const { actor } of equipo) {
        const propios = (await filas(actor.id, 'REGISTRO_COMPLETADO')).filter(
          (f) => f.id_evento === idEvento,
        );
        expect(propios).toHaveLength(1);
        // id_evento es el del evento de registro, nunca el del estudiante.
        expect(propios[0].id_evento).not.toBe(estudiante);
      }
      expect(await filas(estudiante, 'REGISTRO_COMPLETADO')).toHaveLength(0);
    });

    it('la BD rechaza un INSERT repetido', async () => {
      const idEvento = randomUUID();
      const insertar = () =>
        prisma.$executeRaw`
          INSERT INTO notificaciones.historial
            (id_notificacion, id_usuario, rol_destinatario, tipo_mensaje, texto, evento, id_evento)
          VALUES (${randomUUID()}::uuid, ${a.id}::uuid, 'ESTUDIANTE', 'RECORDATORIO_USO',
                  'texto', 'INACTIVIDAD_DIARIA', ${idEvento})`;
      await insertar();
      await expect(insertar()).rejects.toThrow();
    });
  });

  describe('reglas que hace cumplir la BD', () => {
    it('leida_en se guarda una sola vez, aparte de las métricas', async () => {
      const { notificacion } = await registrar(a.id, randomUUID());
      const primera = await leer(a, notificacion.idNotificacion);
      const segunda = await leer(a, notificacion.idNotificacion);
      expect(primera.status).toBe(200);
      const leida1 = (primera.body as { leida_en: string }).leida_en;
      expect(leida1).not.toBeNull();
      expect((segunda.body as { leida_en: string }).leida_en).toBe(leida1);

      const [fila] = await prisma.$queryRaw<
        { tipo_interaccion: string | null; interaccion_en: Date | null }[]
      >`SELECT tipo_interaccion, interaccion_en FROM notificaciones.historial
         WHERE id_notificacion = ${notificacion.idNotificacion}::uuid`;
      expect(fila.tipo_interaccion).toBeNull();
      expect(fila.interaccion_en).toBeNull();

      await expect(
        prisma.$executeRaw`UPDATE notificaciones.historial SET leida_en = now() + interval '1 day'
          WHERE id_notificacion = ${notificacion.idNotificacion}::uuid`,
      ).rejects.toThrow();
    });

    it('rechaza transiciones inválidas y cambios a los datos de origen', async () => {
      const { notificacion } = await registrar(a.id, randomUUID());
      const id = notificacion.idNotificacion;
      await prisma.$executeRaw`UPDATE notificaciones.historial
        SET estado_entrega = 'ENTREGADA', entregado_en = now()
        WHERE id_notificacion = ${id}::uuid`;
      await expect(
        prisma.$executeRaw`UPDATE notificaciones.historial
          SET estado_entrega = 'FALLIDA', causa = 'X_Y', entregado_en = NULL
          WHERE id_notificacion = ${id}::uuid`,
      ).rejects.toThrow();
      await expect(
        prisma.$executeRaw`UPDATE notificaciones.historial SET texto = 'otro'
          WHERE id_notificacion = ${id}::uuid`,
      ).rejects.toThrow();
    });

    it('no admite un aviso del equipo para un estudiante ni borrar filas', async () => {
      await expect(
        prisma.$executeRaw`
          INSERT INTO notificaciones.historial
            (id_notificacion, id_usuario, rol_destinatario, tipo_mensaje, texto, evento, id_evento)
          VALUES (${randomUUID()}::uuid, ${a.id}::uuid, 'ADMINISTRATIVO', 'NUEVO_ESTUDIANTE',
                  'texto', 'REGISTRO_COMPLETADO', ${randomUUID()})`,
      ).rejects.toThrow();
      await expect(
        prismaPermisos.$executeRaw`DELETE FROM notificaciones.historial WHERE id_usuario = ${a.id}::uuid`,
      ).rejects.toThrow();
    });
  });
});
