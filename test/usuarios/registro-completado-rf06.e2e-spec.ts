import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AvisarNuevoEstudianteUseCase } from '../../src/modules/notificaciones/application/use-cases/avisar-nuevo-estudiante.use-case';
import { RegistrarNotificacionHistorialUseCase } from '../../src/modules/notificaciones/application/use-cases/registrar-notificacion-historial.use-case';
import { PrismaRecepcionRegistroCompletadoRepository } from '../../src/modules/notificaciones/infrastructure/persistence/prisma-recepcion-registro-completado.repository';
import { EmailService } from '../../src/modules/usuarios/application/ports/email';
import { RegistroCompletadoPort } from '../../src/modules/usuarios/application/ports/registro-completado.port';
import { RegistroEstudiantePublisher } from '../../src/modules/usuarios/application/ports/registro-estudiante.publisher';
import { idEventoRegistro } from '../../src/modules/usuarios/application/services/id-evento-registro';
import { UsuariosModule } from '../../src/modules/usuarios/usuarios.module';
import {
  instalarFiltroGlobalDeBrisa,
  rechazoHttp,
} from '../support/excepciones-http';

// RF-06 conserva el historial existente y no ejecuta Web Push (HU-25).
jest.mock('web-push', () => ({
  setVapidDetails: jest.fn(),
  sendNotification: jest.fn(),
}));

const url = process.env.RF06_TEST_DATABASE_URL;
const conPostgres = url ? describe : describe.skip;

conPostgres(
  'RF-06: confirmación, recepción M07 e historial en PostgreSQL',
  () => {
    jest.setTimeout(90_000);
    let app: INestApplication;
    let owner: PrismaService;
    let db: PrismaService;
    let dbRolAplicacion: PrismaService;
    let base: string;
    let puerto: RegistroCompletadoPort;
    let eventoConfirmado: {
      id_evento_registro: string;
      id_usuario_estudiante: string;
      fecha_registro_completo: string;
    };
    const admin = randomUUID();
    const coordinador = randomUUID();
    const optOut = randomUUID();
    const inactivo = randomUUID();

    beforeAll(async () => {
      const destino = new URL(url!);
      if (
        destino.hostname !== '127.0.0.1' ||
        !/^\/brisa_rf06_[a-z0-9_]+$/u.test(destino.pathname)
      ) {
        throw new Error(
          'RF-06 requiere una base local desechable brisa_rf06_*.',
        );
      }
      const anterior = process.env.DATABASE_URL;
      try {
        process.env.DATABASE_URL = destino.toString();
        owner = new PrismaService();
        // El registro preexistente necesita los permisos de escritura de M01.
        db = new PrismaService();
        destino.username = 'brisa_app';
        process.env.DATABASE_URL = destino.toString();
        dbRolAplicacion = new PrismaService();
        const modulo = await Test.createTestingModule({
          imports: [
            EventEmitterModule.forRoot({ global: true }),
            UsuariosModule,
          ],
        })
          .overrideProvider(PrismaService)
          .useValue(db)
          .overrideProvider(EmailService)
          .useValue({})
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
        instalarFiltroGlobalDeBrisa(app);
        await app.listen(0, '127.0.0.1');
        base = await app.getUrl();
        puerto = app.get(RegistroCompletadoPort);
        await owner.$executeRaw`
        INSERT INTO usuario.consentimientos (version_consentimiento, url_contenido, titulo)
        VALUES (${randomUUID().slice(0, 8)}, 'https://example.invalid/consentimiento', 'Consentimiento RF-06')`;
        await owner.$executeRaw`
        INSERT INTO usuario.usuarios (id_usuario, correo_electronico, contrasena_hash, rol, estado_registro, estado_cuenta)
        VALUES
          (${admin}::uuid, ${admin + '@example.invalid'}, 'prueba', 'ADMINISTRATIVO', 'REGISTRO_COMPLETO', 'ACTIVA'),
          (${coordinador}::uuid, ${coordinador + '@example.invalid'}, 'prueba', 'COORDINADOR_PSI', 'REGISTRO_COMPLETO', 'ACTIVA'),
          (${optOut}::uuid, ${optOut + '@example.invalid'}, 'prueba', 'ADMINISTRATIVO', 'REGISTRO_COMPLETO', 'ACTIVA'),
          (${inactivo}::uuid, ${inactivo + '@example.invalid'}, 'prueba', 'COORDINADOR_PSI', 'REGISTRO_COMPLETO', 'INACTIVA')`;
        await owner.$executeRaw`
        INSERT INTO notificaciones.preferencias_usuario (id_usuario, activas) VALUES (${optOut}::uuid, false)`;
      } finally {
        if (anterior === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = anterior;
      }
    }, 90_000);

    afterAll(async () => {
      await app?.close();
      await db?.$disconnect();
      await dbRolAplicacion?.$disconnect();
      await owner?.$disconnect();
    });

    function datos(correo = randomUUID() + '@example.invalid') {
      return {
        correoElectronico: correo,
        contrasena: 'Segura123!',
        fechaNacimiento: '2000-01-01',
        ciudad: 'Neiva',
        entidad_educativa: 'Universidad de prueba',
        programa_academico: 'Programa de prueba',
        semestre: 3,
        nivelAcademico: 'PREGRADO',
        fechaInicioConsumo: '2023-01-01',
        fechaUltimoConsumo: '2025-01-01',
        motivoInicioConsumo: 'CURIOSIDAD',
        frecuenciaConsumo: 2,
      };
    }

    async function confirmar(payload: object) {
      const response = await fetch(base + '/usuarios/crear/estudiante', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return {
        status: response.status,
        body: (await response.json()) as unknown,
      };
    }

    async function alumno(correo: string) {
      const [usuario] = await owner.$queryRaw<
        {
          id_usuario: string;
          estado_registro: string;
          fecha_registro: Date;
        }[]
      >`
      SELECT id_usuario, estado_registro::text, fecha_registro
      FROM usuario.usuarios WHERE correo_electronico = ${correo}`;
      return usuario;
    }

    async function avisos(idEvento: string) {
      return owner.$queryRaw<
        {
          id_usuario: string;
          id_evento: string;
          estado: string;
          causa: string | null;
        }[]
      >`
      SELECT id_usuario, id_evento, estado_entrega::text AS estado, causa
      FROM notificaciones.historial WHERE evento='REGISTRO_COMPLETADO' AND id_evento=${idEvento}
      ORDER BY id_usuario`;
    }

    async function recepciones(idEvento: string) {
      return owner.$queryRaw<
        {
          id_usuario_estudiante: string;
          procesado_en: Date | null;
          fecha_registro_completo: Date;
        }[]
      >`
      SELECT id_usuario_estudiante, procesado_en, fecha_registro_completo
      FROM notificaciones.registros_completados_recibidos WHERE id_evento_registro=${idEvento}::uuid`;
    }

    async function estudiantePersistido(estado = 'REGISTRO_COMPLETO') {
      const id = randomUUID();
      await owner.$executeRaw`
      INSERT INTO usuario.usuarios (id_usuario, correo_electronico, contrasena_hash, estado_registro)
      VALUES (${id}::uuid, ${id + '@example.invalid'}, 'prueba', ${estado}::usuario.estado_registro_enum)`;
      return {
        id_evento_registro: idEventoRegistro(id),
        id_usuario_estudiante: id,
        fecha_registro_completo: new Date().toISOString(),
      };
    }

    it('no recibe aviso al abandonar los pasos iniciales ni por el evento anterior de creación', async () => {
      const correo = randomUUID() + '@example.invalid';
      const envio = jest.spyOn(puerto, 'avisarRegistroCompletado');
      expect(
        (
          await confirmar({
            correoElectronico: correo,
            contrasena: 'Segura123!',
          })
        ).status,
      ).toBe(400);
      expect(await alumno(correo)).toBeUndefined();
      const pendiente = await estudiantePersistido('PENDIENTE_CONSENTIMIENTO');
      await app
        .get(RegistroEstudiantePublisher)
        .publicar(pendiente.id_usuario_estudiante);
      expect(await recepciones(pendiente.id_evento_registro)).toHaveLength(0);
      expect(envio).not.toHaveBeenCalled();
      envio.mockRestore();
    });

    it('confirma el registro y avisa exactamente una vez a los destinatarios de M07', async () => {
      const payload = datos();
      const envio = jest.spyOn(puerto, 'avisarRegistroCompletado');
      const respuesta = await confirmar(payload);
      expect(respuesta.status).toBe(201);
      expect(respuesta.body).toMatchObject({
        estado_registro: 'REGISTRO_COMPLETO',
      });
      const usuario = await alumno(payload.correoElectronico);
      expect(usuario.estado_registro).toBe('REGISTRO_COMPLETO');
      eventoConfirmado = {
        id_evento_registro: idEventoRegistro(usuario.id_usuario),
        id_usuario_estudiante: usuario.id_usuario,
        fecha_registro_completo: usuario.fecha_registro.toISOString(),
      };
      expect(envio).toHaveBeenCalledTimes(1);
      expect(envio).toHaveBeenCalledWith(eventoConfirmado);
      const recibidos = await recepciones(eventoConfirmado.id_evento_registro);
      expect(recibidos).toHaveLength(1);
      expect(recibidos[0]).toMatchObject({
        id_usuario_estudiante: usuario.id_usuario,
        fecha_registro_completo: usuario.fecha_registro,
      });
      expect(recibidos[0].procesado_en).toBeInstanceOf(Date);
      const historial = await avisos(eventoConfirmado.id_evento_registro);
      expect(historial).toHaveLength(3);
      expect(historial).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id_usuario: admin, estado: 'GENERADA' }),
          expect.objectContaining({
            id_usuario: coordinador,
            estado: 'GENERADA',
          }),
          expect.objectContaining({
            id_usuario: optOut,
            estado: 'NO_ENVIADA',
            causa: 'OPT_OUT_ACTIVO',
          }),
        ]),
      );
      expect(
        historial.some(
          (fila) =>
            fila.id_usuario === inactivo ||
            fila.id_usuario === usuario.id_usuario,
        ),
      ).toBe(false);
      expect((await confirmar(payload)).status).toBeGreaterThanOrEqual(400);
      expect(envio).toHaveBeenCalledTimes(1);
      envio.mockRestore();
    });

    it('rechaza el origen no autorizado y reconoce el evento repetido incluso si cambia el equipo', async () => {
      await expect(
        rechazoHttp(
          app
            .get(AvisarNuevoEstudianteUseCase)
            .execute(eventoConfirmado, 'M08'),
        ),
      ).rejects.toMatchObject({ status: 403 });
      const otro = randomUUID();
      await owner.$executeRaw`
      INSERT INTO usuario.usuarios(id_usuario, correo_electronico, contrasena_hash, rol)
      VALUES (${otro}::uuid, ${otro + '@example.invalid'}, 'prueba', 'ADMINISTRATIVO')`;
      const resultados = await Promise.all(
        Array.from({ length: 5 }, () =>
          puerto.avisarRegistroCompletado(eventoConfirmado),
        ),
      );
      expect(resultados).toEqual(
        Array.from({ length: 5 }, () => ({ recibido: true })),
      );
      expect(await avisos(eventoConfirmado.id_evento_registro)).toHaveLength(3);
    });

    it('un fallo del adaptador no revierte la confirmación ni la sesión del estudiante', async () => {
      const payload = datos();
      const envio = jest
        .spyOn(puerto, 'avisarRegistroCompletado')
        .mockRejectedValueOnce(new Error('M07 no disponible'));
      try {
        const respuesta = await confirmar(payload);
        expect(respuesta.status).toBe(201);
        const usuario = await alumno(payload.correoElectronico);
        expect(usuario.estado_registro).toBe('REGISTRO_COMPLETO');
        const [persistencia] = await owner.$queryRaw<
          { bases: number; sesiones: number }[]
        >`
        SELECT (SELECT count(*)::int FROM usuario.linea_base WHERE id_usuario=${usuario.id_usuario}::uuid) AS bases,
               (SELECT count(*)::int FROM usuario.sesiones WHERE id_usuario=${usuario.id_usuario}::uuid) AS sesiones`;
        expect(persistencia).toMatchObject({ bases: 1, sesiones: 1 });
        expect(
          await recepciones(idEventoRegistro(usuario.id_usuario)),
        ).toHaveLength(0);
        expect(envio).toHaveBeenCalledTimes(1);
      } finally {
        envio.mockRestore();
      }
    });

    it('reserva de forma atómica el mismo evento cuando llega simultáneamente por primera vez', async () => {
      const evento = await estudiantePersistido();
      const registrar = jest.spyOn(
        app.get(RegistrarNotificacionHistorialUseCase),
        'execute',
      );
      try {
        const respuestas = await Promise.all(
          Array.from({ length: 8 }, () =>
            puerto.avisarRegistroCompletado(evento),
          ),
        );
        expect(respuestas.every((r) => r.recibido === true)).toBe(true);
        const historial = await avisos(evento.id_evento_registro);
        expect(historial).toHaveLength(4);
        expect(registrar).toHaveBeenCalledTimes(4);
        expect(
          (await recepciones(evento.id_evento_registro))[0].procesado_en,
        ).toBeInstanceOf(Date);
      } finally {
        registrar.mockRestore();
      }
    });

    it('reintenta un fallo parcial conservando los avisos exitosos sin duplicarlos', async () => {
      const evento = await estudiantePersistido();
      const registrar = jest
        .spyOn(app.get(RegistrarNotificacionHistorialUseCase), 'execute')
        .mockRejectedValueOnce(new Error('fallo simulado'));
      try {
        await expect(
          puerto.avisarRegistroCompletado(evento),
        ).rejects.toBeInstanceOf(AggregateError);
        expect(
          (await recepciones(evento.id_evento_registro))[0].procesado_en,
        ).toBeNull();
        const previos = await avisos(evento.id_evento_registro);
        expect(previos).toHaveLength(3);
        await expect(puerto.avisarRegistroCompletado(evento)).resolves.toEqual({
          recibido: true,
        });

        const finales = await avisos(evento.id_evento_registro);
        expect(finales).toHaveLength(4);
        expect(new Set(finales.map((f) => f.id_usuario)).size).toBe(4);
        expect(
          (await recepciones(evento.id_evento_registro))[0].procesado_en,
        ).not.toBeNull();
      } finally {
        registrar.mockRestore();
      }
    });

    it('los permisos de la nueva migración permiten reservar, liberar y confirmar como brisa_app', async () => {
      const evento = await estudiantePersistido();
      const repo = new PrismaRecepcionRegistroCompletadoRepository(
        dbRolAplicacion,
      );
      const primera = randomUUID();
      const segunda = randomUUID();
      const tercera = randomUUID();
      expect(await repo.reservar(evento, primera)).toBe(true);
      expect(await repo.reservar(evento, segunda)).toBe(false);
      await repo.liberar(evento.id_evento_registro, primera);
      expect(await repo.reservar(evento, segunda)).toBe(true);
      await owner.$executeRaw`
        UPDATE notificaciones.registros_completados_recibidos
        SET reserva_hasta = clock_timestamp() - interval '1 second'
        WHERE id_evento_registro = ${evento.id_evento_registro}::uuid`;
      expect(await repo.reservar(evento, tercera)).toBe(true);
      await expect(
        repo.completar(evento.id_evento_registro, segunda),
      ).rejects.toMatchObject({
        codigo: 'RECEPCION_REGISTRO_NO_DISPONIBLE',
      });
      await repo.completar(evento.id_evento_registro, tercera);
      expect(await repo.reservar(evento, randomUUID())).toBe(false);
      expect(
        (await recepciones(evento.id_evento_registro))[0].procesado_en,
      ).not.toBeNull();
    });
  },
);
