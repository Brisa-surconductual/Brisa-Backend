import type { INestApplication } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../../prisma/prisma.service';
import { ChatModule } from '../../src/modules/chat/chat.module';
import { EvaluarInactividadUseCase } from '../../src/modules/seguimiento/application/use-cases/evaluar-inactividad.use-case';
import { ProcesarRecalculoUseCase } from '../../src/modules/seguimiento/application/use-cases/procesar-recalculo.use-case';
import {
  diaColombia,
  moverDia,
} from '../../src/modules/seguimiento/domain/consumo/frecuencia-consumo.calculador';
import { ProcesoDiarioCron } from '../../src/modules/seguimiento/infrastructure/cron/proceso-diario.cron';
import { SessionCookieConfig } from '../../src/modules/usuarios/application/ports/session-cookie-config';
import { SessionTokenHasher } from '../../src/modules/usuarios/application/ports/session-token-hasher';

const url = process.env.RF68_ENTRADA_CHAT_TEST_DATABASE_URL;
const conPostgres = url ? describe : describe.skip;
const ruta = '/chat/sesiones/iniciar';
const instante = (dia: string) => new Date(`${dia}T00:00:00-05:00`);

conPostgres('RF-68 (resolución al entrar al chat por HTTP)', () => {
  let owner: PrismaClient;
  let app: INestApplication;
  let api: string;
  const hoy = diaColombia(new Date());
  const inicio = moverDia(hoy, -9);
  const admin = randomUUID();
  const cronograma = randomUUID();
  const unidad = randomUUID();
  const flujo = randomUUID();
  const nodo = randomUUID();
  const consentimiento = randomUUID();

  beforeAll(async () => {
    const destino = new URL(url!);
    if (
      destino.hostname !== '127.0.0.1' ||
      !/^\/brisa_rf68_[a-z0-9_]+$/u.test(destino.pathname)
    ) {
      throw new Error('RF-68 requiere PostgreSQL local desechable.');
    }
    owner = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: destino.toString(),
        options: '-c timezone=UTC',
      }),
      transactionOptions: { maxWait: 20_000, timeout: 20_000 },
    });
    await owner.$queryRaw`SELECT 1`;
    const modulo = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot({ global: true }), ChatModule],
    })
      .overrideProvider(PrismaService)
      .useValue(owner)
      .overrideProvider(ProcesoDiarioCron)
      .useValue({})
      .compile();
    app = modulo.createNestApplication();
    app.use(cookieParser());
    await app.listen(0, '127.0.0.1');
    api = await app.getUrl();
    await owner.$transaction([
      owner.$executeRaw`
        INSERT INTO usuario.consentimientos (id_consentimiento, version_consentimiento, url_contenido, titulo)
        VALUES (${consentimiento}::uuid, ${consentimiento.slice(0, 8)}, 'https://example.invalid/consentimiento', 'Consentimiento de prueba')`,
      owner.$executeRaw`
        INSERT INTO usuario.usuarios (id_usuario, correo_electronico, contrasena_hash, rol)
        VALUES (${admin}::uuid, ${`${admin}@example.invalid`}, ${randomUUID()}, 'ADMINISTRATIVO')`,
      owner.$executeRaw`
        INSERT INTO cronograma.cronogramas (id_cronograma, nombre_cronograma, estado, fecha_activacion)
        VALUES (${cronograma}::uuid, 'RF-68 entrada al chat', 'ACTIVO', ${instante(inicio)})`,
      owner.$executeRaw`
        INSERT INTO cronograma.unidades_temporales (id_unidad_temporal, id_cronograma, nombre_unidad, orden_unidad, fecha_inicio, fecha_fin)
        VALUES (${unidad}::uuid, ${cronograma}::uuid, 'Semana 1', 1, ${inicio}::date, ${moverDia(hoy, -3)}::date),
               (${randomUUID()}::uuid, ${cronograma}::uuid, 'Semana 2', 2, ${moverDia(hoy, -2)}::date, ${moverDia(hoy, 4)}::date)`,
      owner.$executeRaw`
        INSERT INTO chat.flujo_conversacion (id_flujo, nombre, modalidad, version, creado_por, id_unidad_temporal)
        VALUES (${flujo}::uuid, 'RF-68 entrada al chat', 'GRUPAL', 1, ${admin}::uuid, ${unidad}::uuid)`,
      owner.$executeRaw`
        INSERT INTO chat.tipo_nodo (nombre) VALUES ('MENSAJE') ON CONFLICT (nombre) DO NOTHING`,
      owner.$executeRaw`
        INSERT INTO chat.nodos (id_nodo, id_flujo, id_tipo_nodo, contenido, creado_por, es_nodo_inicial, orden, dia_unidad)
        SELECT ${nodo}::uuid, ${flujo}::uuid, id_tipo_nodo, '{"texto":"Bienvenido"}', ${admin}::uuid, true, 1, 1
        FROM chat.tipo_nodo WHERE nombre = 'MENSAJE'`,
      owner.$executeRaw`
        UPDATE chat.flujo_conversacion SET estado = 'PUBLICADO' WHERE id_flujo = ${flujo}::uuid`,
    ]);
  }, 90_000);

  afterAll(async () => {
    await app?.close();
    await owner?.$disconnect();
  });

  async function crearEstudiante() {
    const id = randomUUID();
    const token = randomUUID();
    const csrf = randomUUID();
    const hasher = app.get(SessionTokenHasher);
    const tokenHash = await hasher.hash(token);
    const csrfHash = await hasher.hash(csrf);
    await owner.$transaction([
      owner.$executeRaw`
        INSERT INTO usuario.usuarios (id_usuario, correo_electronico, contrasena_hash, rol, estado_registro,
          consentimiento_aceptado, registro_consumo_aceptado, id_consentimiento)
        VALUES (${id}::uuid, ${`${id}@example.invalid`}, ${randomUUID()}, 'ESTUDIANTE',
          'REGISTRO_COMPLETO', true, true, ${consentimiento}::uuid)`,
      owner.$executeRaw`
        INSERT INTO usuario.sesiones (id_usuario, token_hash, csrf_token_hash, alcance_sesion)
        VALUES (${id}::uuid, ${tokenHash}, ${csrfHash}, 'COMPLETA')`,
      owner.$executeRaw`
        INSERT INTO cronograma.cronogramas_usuario (id_usuario, id_cronograma, fecha_inicio_usuario)
        VALUES (${id}::uuid, ${cronograma}::uuid, ${instante(inicio)})`,
    ]);
    return {
      id,
      csrf,
      cookie: `${app.get(SessionCookieConfig).obtenerNombreCookie()}=${token}`,
    };
  }

  function buscarAlertas(id: string) {
    return owner.$queryRaw<
      { id_alerta: string; estado: string; fecha_resolucion: string | null }[]
    >`
      SELECT id_alerta, estado_senal::text AS estado,
        seguimiento.fn_dia_local(fecha_resolucion)::text AS fecha_resolucion
      FROM seguimiento.inactividad WHERE id_usuario = ${id}::uuid`;
  }

  it.each([
    { escenario: 'sesión nueva', status: 201, reanudada: false },
    { escenario: 'sesión reanudada', status: 200, reanudada: true },
  ])(
    'resuelve la alerta al entrar con $escenario',
    async ({ status, reanudada }) => {
      const estudiante = await crearEstudiante();
      const idAnterior = randomUUID();
      if (reanudada) {
        await owner.$transaction([
          owner.$executeRaw`
          INSERT INTO chat.sesiones (id_sesion, id_usuario, id_flujo_conversacional, version_arbol_utilizada,
            modalidad_activa, id_nodo_actual, fecha_inicio, fecha_ultima_interaccion)
          VALUES (${idAnterior}::uuid, ${estudiante.id}::uuid, ${flujo}::uuid, 1, 'GRUPAL', ${nodo}::uuid,
            ${instante(inicio)}, ${instante(inicio)})`,
          owner.$executeRaw`
          INSERT INTO chat.estado_sesiones (id_sesion) VALUES (${idAnterior}::uuid)`,
        ]);
      }
      const evaluar = app.get(EvaluarInactividadUseCase);
      await evaluar.ejecutarEvaluacionDiaria(instante(moverDia(hoy, -3)));
      expect(await buscarAlertas(estudiante.id)).toEqual([]);
      await evaluar.ejecutarEvaluacionDiaria(instante(moverDia(hoy, -1)));
      const [alerta] = await buscarAlertas(estudiante.id);
      expect(alerta).toMatchObject({
        estado: 'ACTIVA',
        fecha_resolucion: null,
      });
      // La asignación de cronograma genera recálculos ajenos a este ingreso.
      await owner.$executeRaw`
        DELETE FROM seguimiento.cola_recalculo WHERE id_usuario = ${estudiante.id}::uuid`;

      await request(api)
        .post(ruta)
        .set('Cookie', estudiante.cookie)
        .expect(403);
      expect(
        await owner.$queryRaw`
          SELECT id_usuario FROM seguimiento.actividad_entrada_chat WHERE id_usuario = ${estudiante.id}::uuid
        `,
      ).toEqual([]);
      const respuesta = await request(api)
        .post(ruta)
        .set('Cookie', estudiante.cookie)
        .set('X-CSRF-Token', estudiante.csrf);
      const body: unknown = respuesta.body;
      expect({ status: respuesta.status, body }).toMatchObject({
        status,
        body: { data: { reanudada } },
      });
      expect(
        await owner.$queryRaw`
          SELECT fuentes::text[] AS fuentes FROM seguimiento.cola_recalculo
          WHERE id_usuario = ${estudiante.id}::uuid AND estado = 'PENDIENTE'
        `,
      ).toEqual([{ fuentes: ['ENTRADA_CHAT'] }]);

      // Se procesa RF-56 sin enviar una respuesta ni volver a ejecutar el cron diario.
      await expect(
        app.get(ProcesarRecalculoUseCase).procesarSiguiente(),
      ).resolves.toBe(true);
      expect(await buscarAlertas(estudiante.id)).toEqual([
        {
          id_alerta: alerta.id_alerta,
          estado: 'RESUELTA',
          fecha_resolucion: hoy,
        },
      ]);
      expect(
        await owner.$queryRaw`
      SELECT id_sesion FROM seguimiento.sesiones_chat WHERE id_usuario = ${estudiante.id}::uuid
    `,
      ).toEqual([]);
      if (reanudada) {
        expect(respuesta.body).toMatchObject({
          data: { sesion: { id_sesion: idAnterior } },
        });
        expect(
          await owner.$queryRaw`
        SELECT fecha_ultima_interaccion FROM chat.sesiones WHERE id_sesion = ${idAnterior}::uuid
      `,
        ).toEqual([{ fecha_ultima_interaccion: instante(inicio) }]);
      }
    },
    60_000,
  );
});
