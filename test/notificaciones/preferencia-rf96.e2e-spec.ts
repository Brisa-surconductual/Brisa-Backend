import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import * as dotenv from 'dotenv';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../../prisma/prisma.service';
import { EnviarNotificacionPushUseCase } from '../../src/modules/notificaciones/application/use-cases/enviar-notificacion-push.use-case';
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
 * RF-96, integración con una BD real de config/.env (brisa_dev) o una local de
 * prueba (brisa_rf96_scratch), con la migración `notificaciones_preferencia_rf96`
 * aplicada. Solo corre con RF96_E2E_REAL_DB=1. Crea usuarios @example.invalid y
 * al terminar los borra (preferencia, su historial e historial de notificaciones
 * se van con ellos por ON DELETE CASCADE). El equipo se simula con usuarios de
 * prueba: nunca se avisa al equipo real.
 */
dotenv.config({ path: './config/.env' });
const BASES_PERMITIDAS = ['/brisa_dev', '/brisa_rf96_scratch'];
const habilitada = process.env.RF96_E2E_REAL_DB === '1';
const conBd = habilitada ? describe : describe.skip;

type Actor = Awaited<ReturnType<typeof crearActorConSesion>>;
type Rol = 'ESTUDIANTE' | 'ADMINISTRATIVO' | 'COORDINADOR_PSI';
interface RespuestaPut {
  activas: boolean;
  actualizado_en: string | null;
  canceladas: number;
}

conBd('RF-96: preferencia de notificaciones (BD real)', () => {
  jest.setTimeout(120_000);
  let app: INestApplication;
  let prisma: PrismaService;
  let prismaPermisos: PrismaService;
  const ids: string[] = [];
  const equipo: { actor: Actor; rol: 'ADMINISTRATIVO' | 'COORDINADOR_PSI' }[] =
    [];

  const http = () =>
    request(app.getHttpServer() as Parameters<typeof request>[0]);
  const obtener = (actor: Actor) =>
    http().get('/notificaciones/preferencia').set('Cookie', actor.cookie);
  const poner = (actor: Actor, cuerpo: unknown) =>
    http()
      .put('/notificaciones/preferencia')
      .set('Cookie', actor.cookie)
      .set('X-CSRF-Token', actor.csrf)
      .send(cuerpo as object);
  const apagar = async (actor: Actor) =>
    (await poner(actor, { activas: false })).body as RespuestaPut;

  const nuevoActor = async (rol: Rol): Promise<Actor> => {
    const actor = await crearActorConSesion(app, prisma, rol, 'RF-96');
    ids.push(actor.id);
    return actor;
  };

  const registrar = (
    idUsuario: string,
    estadoEntrega: 'GENERADA' | 'PENDIENTE' | 'NO_ENVIADA' = 'PENDIENTE',
    causa: string | null = null,
  ) =>
    app.get(RegistrarNotificacionHistorialUseCase).execute({
      idNotificacion: randomUUID(),
      idUsuario,
      rolDestinatario: 'ESTUDIANTE',
      tipoMensaje: 'RECORDATORIO_USO',
      idMensaje: null,
      texto: 'Tu diario te espera.',
      evento: 'INACTIVIDAD_DIARIA',
      idEvento: randomUUID(),
      destino: 'DIARIO',
      estadoEntrega,
      causa,
    });

  const sembrarEnvio = async (idUsuario: string, idNotificacion: string) => {
    await prisma.$executeRaw`
      INSERT INTO notificaciones.envios_push
        (id_notificacion, id_usuario, payload, expira_en)
      VALUES (${idNotificacion}::uuid, ${idUsuario}::uuid,
              '{"cuerpo":"hola"}'::jsonb, now() + interval '1 hour')`;
  };

  const estadoHistorial = async (idNotificacion: string) =>
    (
      await prisma.$queryRaw<{ estado: string; causa: string | null }[]>`
        SELECT estado_entrega::text AS estado, causa
          FROM notificaciones.historial WHERE id_notificacion = ${idNotificacion}::uuid`
    )[0];
  const estadoEnvio = async (idNotificacion: string) =>
    (
      await prisma.$queryRaw<{ estado: string; causa: string | null }[]>`
        SELECT estado::text AS estado, causa
          FROM notificaciones.envios_push WHERE id_notificacion = ${idNotificacion}::uuid`
    )[0];
  const cambios = (idUsuario: string) =>
    prisma.$queryRaw<{ activas: boolean; canceladas: number }[]>`
      SELECT activas, canceladas FROM notificaciones.preferencias_historial
       WHERE id_usuario = ${idUsuario}::uuid ORDER BY cambiado_en`;
  const filas = (idUsuario: string) =>
    prisma.$queryRaw<{ estado: string; causa: string | null }[]>`
      SELECT estado_entrega::text AS estado, causa
        FROM notificaciones.historial WHERE id_usuario = ${idUsuario}::uuid`;

  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL ?? 'postgres://invalida');
    if (!BASES_PERMITIDAS.includes(url.pathname)) {
      throw new Error(
        `Esta prueba solo corre contra ${BASES_PERMITIDAS.join(' o ')}.`,
      );
    }
    prisma = new PrismaService();
    prismaPermisos = prisma;
    if (
      url.hostname === '127.0.0.1' &&
      url.pathname === '/brisa_rf96_scratch'
    ) {
      // Los fixtures locales requieren propietario; la inmutabilidad del
      // historial de preferencias se verifica con el rol de aplicación.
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
  });

  afterAll(async () => {
    if (prisma && ids.length > 0) {
      await prisma.$executeRaw`DELETE FROM usuario.sesiones WHERE id_usuario = ANY(${ids}::uuid[])`;
      await prisma.$executeRaw`DELETE FROM usuario.usuarios WHERE id_usuario = ANY(${ids}::uuid[])`;
      await prisma.$executeRaw`DELETE FROM usuario.consentimientos WHERE motivo_invalidacion = 'Prueba RF-96'`;
    }
    await app?.close();
    if (prismaPermisos !== prisma) await prismaPermisos?.$disconnect();
  });

  describe('contrato HTTP', () => {
    it.each<Rol>(['ESTUDIANTE', 'ADMINISTRATIVO', 'COORDINADOR_PSI'])(
      '%s: sin cambios previos está activa y sin fecha',
      async (rol) => {
        const actor = await nuevoActor(rol);
        const r = await obtener(actor);
        expect(r.status).toBe(200);
        expect(r.headers['cache-control']).toBe('no-store');
        expect(r.body).toEqual({ activas: true, actualizado_en: null });
      },
    );

    it('valida el cuerpo, exige CSRF y sesión', async () => {
      const actor = await nuevoActor('ESTUDIANTE');
      expect((await poner(actor, {})).status).toBe(400);
      expect((await poner(actor, { activas: 'false' })).status).toBe(400);
      expect(
        (await poner(actor, { activas: false, id_usuario: randomUUID() }))
          .status,
      ).toBe(400);
      expect(
        (
          await http()
            .put('/notificaciones/preferencia')
            .set('Cookie', actor.cookie)
            .send({ activas: false })
        ).status,
      ).toBe(403);
      expect(
        (
          await http()
            .put('/notificaciones/preferencia')
            .send({ activas: false })
        ).status,
      ).toBe(401);
      expect((await obtener(actor)).body).toEqual({
        activas: true,
        actualizado_en: null,
      });
    });
  });

  describe('apagar cancela lo pendiente', () => {
    let a: Actor;
    let b: Actor;
    const por: Record<string, string> = {};
    let respuesta: RespuestaPut;

    beforeAll(async () => {
      a = await nuevoActor('ESTUDIANTE');
      b = await nuevoActor('ESTUDIANTE');
      por.generada = (
        await registrar(a.id, 'GENERADA')
      ).notificacion.idNotificacion;
      por.pendiente = (
        await registrar(a.id, 'PENDIENTE')
      ).notificacion.idNotificacion;
      por.pendienteConEnvio = (
        await registrar(a.id, 'PENDIENTE')
      ).notificacion.idNotificacion;
      por.entregada = (
        await registrar(a.id, 'PENDIENTE')
      ).notificacion.idNotificacion;
      await prisma.$executeRaw`
        UPDATE notificaciones.historial
           SET estado_entrega = 'ENTREGADA', entregado_en = now()
         WHERE id_notificacion = ${por.entregada}::uuid`;
      por.envioSinHistorial = randomUUID();
      por.ajena = (
        await registrar(b.id, 'PENDIENTE')
      ).notificacion.idNotificacion;
      // Un envío con su fila de historial no debe contarse dos veces.
      await sembrarEnvio(a.id, por.pendienteConEnvio);
      await sembrarEnvio(a.id, por.envioSinHistorial);
      await sembrarEnvio(b.id, por.ajena);

      respuesta = await apagar(a);
    });

    it('responde cuántas canceló sin contar dos veces el mismo aviso', () => {
      expect(respuesta.activas).toBe(false);
      expect(respuesta.actualizado_en).not.toBeNull();
      // generada + pendiente + pendienteConEnvio (historial) + envioSinHistorial.
      expect(respuesta.canceladas).toBe(4);
    });

    it('el historial queda CANCELADA con OPT_OUT_ACTIVO, salvo lo ya entregado', async () => {
      for (const clave of ['generada', 'pendiente', 'pendienteConEnvio']) {
        expect(await estadoHistorial(por[clave])).toEqual({
          estado: 'CANCELADA',
          causa: 'OPT_OUT_ACTIVO',
        });
      }
      expect((await estadoHistorial(por.entregada)).estado).toBe('ENTREGADA');
    });

    it('la cola técnica queda CANCELADA y el envío ya entregado no se toca', async () => {
      expect(await estadoEnvio(por.pendienteConEnvio)).toEqual({
        estado: 'CANCELADA',
        causa: 'OPT_OUT_ACTIVO',
      });
      expect(await estadoEnvio(por.envioSinHistorial)).toEqual({
        estado: 'CANCELADA',
        causa: 'OPT_OUT_ACTIVO',
      });
    });

    it('no toca los avisos de otro usuario', async () => {
      expect((await estadoHistorial(por.ajena)).estado).toBe('PENDIENTE');
      expect((await estadoEnvio(por.ajena)).estado).toBe('PENDIENTE');
      expect((await obtener(b)).body).toEqual({
        activas: true,
        actualizado_en: null,
      });
    });

    it('guarda el cambio y repetirlo no cambia nada ni deja otro registro', async () => {
      const segunda = await apagar(a);
      expect(segunda).toEqual({
        activas: false,
        actualizado_en: respuesta.actualizado_en,
        canceladas: 0,
      });
      expect(await cambios(a.id)).toEqual([{ activas: false, canceladas: 4 }]);
      expect((await obtener(a)).body).toEqual({
        activas: false,
        actualizado_en: respuesta.actualizado_en,
      });
    });

    it('sigue leyendo su historial: no se restringe nada', async () => {
      const r = await http()
        .get('/notificaciones/historial')
        .set('Cookie', a.cookie);
      expect(r.status).toBe(200);
    });
  });

  describe('con la preferencia apagada', () => {
    let a: Actor;

    beforeAll(async () => {
      a = await nuevoActor('ESTUDIANTE');
      await apagar(a);
    });

    it('un evento nuevo se registra NO_ENVIADA con OPT_OUT_ACTIVO', async () => {
      const { notificacion } = await registrar(a.id, 'GENERADA');
      expect(await estadoHistorial(notificacion.idNotificacion)).toEqual({
        estado: 'NO_ENVIADA',
        causa: 'OPT_OUT_ACTIVO',
      });
    });

    it('un evento que ya llega NO_ENVIADA conserva su causa', async () => {
      const { notificacion } = await registrar(
        a.id,
        'NO_ENVIADA',
        'FUERA_DE_FRANJA',
      );
      expect((await estadoHistorial(notificacion.idNotificacion)).causa).toBe(
        'FUERA_DE_FRANJA',
      );
    });

    it('el envío push queda CANCELADA y no sale nada', async () => {
      const idNotificacion = randomUUID();
      const resultado = await app.get(EnviarNotificacionPushUseCase).execute({
        idNotificacion,
        idUsuario: a.id,
        payload: { cuerpo: 'Hola' },
        ttlSegundos: 3600,
      });
      expect(resultado).toMatchObject({
        estado: 'CANCELADA',
        causa: 'OPT_OUT_ACTIVO',
      });
      expect(await estadoEnvio(idNotificacion)).toEqual({
        estado: 'CANCELADA',
        causa: 'OPT_OUT_ACTIVO',
      });
    });

    it('al encender no se reenvía nada de lo ocurrido apagado', async () => {
      const antes = await filas(a.id);
      const r = await poner(a, { activas: true });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ activas: true, canceladas: 0 });
      const despues = await filas(a.id);
      expect(despues).toEqual(antes);
      expect(despues.every((f) => f.estado === 'NO_ENVIADA')).toBe(true);
      expect(await cambios(a.id)).toEqual([
        { activas: false, canceladas: 0 },
        { activas: true, canceladas: 0 },
      ]);
    });

    it('encendida de nuevo, un evento vuelve a registrarse normal', async () => {
      const { notificacion } = await registrar(a.id, 'GENERADA');
      expect((await estadoHistorial(notificacion.idNotificacion)).estado).toBe(
        'GENERADA',
      );
    });
  });

  describe('el equipo', () => {
    it('apagar deja sin aviso solo a quien apaga', async () => {
      const coordinador = await nuevoActor('COORDINADOR_PSI');
      const administrativo = await nuevoActor('ADMINISTRATIVO');
      equipo.length = 0;
      equipo.push(
        { actor: coordinador, rol: 'COORDINADOR_PSI' },
        { actor: administrativo, rol: 'ADMINISTRATIVO' },
      );
      await apagar(coordinador);

      const estudiante = await nuevoActor('ESTUDIANTE');
      await app.get(RegistroCompletadoPort).avisarRegistroCompletado({
        id_evento_registro: idEventoRegistro(estudiante.id),
        id_usuario_estudiante: estudiante.id,
        fecha_registro_completo: new Date().toISOString(),
      });

      expect(await filas(coordinador.id)).toEqual([
        { estado: 'NO_ENVIADA', causa: 'OPT_OUT_ACTIVO' },
      ]);
      // Sin dispositivo suscrito no se intenta el envío (RF-172).
      expect(await filas(administrativo.id)).toEqual([
        { estado: 'NO_ENVIADA', causa: 'SUSCRIPCION_NO_REGISTRADA' },
      ]);
      // Nadie recibe aviso de que el coordinador apagó el interruptor.
      expect(await filas(administrativo.id)).toHaveLength(1);
    });
  });

  describe('concurrencia e integridad', () => {
    it('varios PUT iguales a la vez dejan un solo cambio', async () => {
      const a = await nuevoActor('ESTUDIANTE');
      await registrar(a.id, 'PENDIENTE');
      const respuestas = await Promise.all(
        Array.from({ length: 6 }, () => apagar(a)),
      );
      expect(respuestas.every((r) => r.activas === false)).toBe(true);
      expect(respuestas.reduce((s, r) => s + r.canceladas, 0)).toBe(1);
      expect(await cambios(a.id)).toEqual([{ activas: false, canceladas: 1 }]);
    });

    it('apagar y encender a la vez termina en un estado coherente con su historial', async () => {
      const a = await nuevoActor('ESTUDIANTE');
      await apagar(a);
      await Promise.all([
        poner(a, { activas: true }),
        poner(a, { activas: false }),
        poner(a, { activas: true }),
        poner(a, { activas: false }),
      ]);
      const vigente = (await obtener(a)).body as { activas: boolean };
      const historial = await cambios(a.id);
      expect(historial.at(-1)?.activas).toBe(vigente.activas);
      // Cada registro es un cambio real: nunca dos iguales seguidos.
      historial.forEach((c, i) => {
        if (i > 0) expect(c.activas).not.toBe(historial[i - 1].activas);
      });
    });

    it('el historial de cambios no se modifica ni se borra con el rol de la aplicación', async () => {
      const a = await nuevoActor('ESTUDIANTE');
      await apagar(a);
      await expect(
        prismaPermisos.$executeRaw`UPDATE notificaciones.preferencias_historial SET activas = true WHERE id_usuario = ${a.id}::uuid`,
      ).rejects.toThrow();
      await expect(
        prismaPermisos.$executeRaw`DELETE FROM notificaciones.preferencias_historial WHERE id_usuario = ${a.id}::uuid`,
      ).rejects.toThrow();
      expect(await cambios(a.id)).toHaveLength(1);
    });
  });
});
