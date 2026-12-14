import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import { setTimeout as esperar } from 'node:timers/promises';
import request from 'supertest';
import { PrismaService } from '../../prisma/prisma.service';
import { AppModule } from '../../src/app.module';
import { ProcesarRespuestaUseCase } from '../../src/modules/chat/application/use-cases/sesion/procesar-respuesta.use-case';
import { PasswordHasher } from '../../src/modules/usuarios/application/ports/password-hasher';

// Jest ejecuta esta suite en CommonJS; Web Push es ESM y no interviene en los flujos probados.
jest.mock('web-push', () => ({}));

const urlBd = process.env.SEGUIMIENTO_STACK_TEST_DATABASE_URL;
const urlRedis = process.env.SEGUIMIENTO_STACK_TEST_REDIS_URL;
const conServicios = urlBd && urlRedis ? describe : describe.skip;

conServicios('Seguimiento integrado (RF-79, RF-53 y RF-55)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let api: string;
  const entorno = {
    DATABASE_URL: urlBd,
    CHAT_SEGUIMIENTO_REDIS_URL: urlRedis,
    AUDITORIA_REDIS_URL: urlRedis,
    DIARIO_METRICAS_REDIS_URL: urlRedis,
  };
  const previos = new Map<string, string | undefined>();

  beforeAll(async () => {
    const bd = new URL(urlBd!);
    const redis = new URL(urlRedis!);
    if (
      bd.hostname !== '127.0.0.1' ||
      !/^\/brisa_seguimiento_[a-z0-9_]+$/u.test(bd.pathname) ||
      redis.protocol !== 'redis:' ||
      redis.hostname !== '127.0.0.1' ||
      redis.port !== '56394'
    ) {
      throw new Error(
        'Se requieren PostgreSQL y Redis desechables de Seguimiento en 127.0.0.1.',
      );
    }
    for (const [clave, valor] of Object.entries(entorno)) {
      previos.set(clave, process.env[clave]);
      process.env[clave] = valor;
    }

    app = await NestFactory.create(AppModule, {
      abortOnError: false,
      logger: false,
    });
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.listen(0, '127.0.0.1');
    api = await app.getUrl();
    prisma = app.get(PrismaService);
  }, 45_000);

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      for (const [clave, valor] of previos) {
        if (valor === undefined) delete process.env[clave];
        else process.env[clave] = valor;
      }
    }
  }, 30_000);

  it('levanta AppModule y aplica al chat el umbral guardado desde el panel', async () => {
    await request(api)
      .get('/health')
      .expect(200)
      .expect({
        status: 'ok',
        revision: process.env.RENDER_GIT_COMMIT ?? 'local',
      });

    const admin = randomUUID();
    const correo = `${admin}@example.invalid`;
    const contrasena = `${randomUUID()}!aA7`;
    const hash = await app.get(PasswordHasher).hash(contrasena);
    await prisma.$executeRaw`
      INSERT INTO usuario.usuarios (id_usuario, correo_electronico, contrasena_hash, rol, estado_registro)
      VALUES (${admin}::uuid, ${correo}, ${hash}, 'ADMINISTRATIVO', 'REGISTRO_COMPLETO')`;

    const panel = request.agent(api);
    const login = await panel
      .post('/usuarios/iniciar-sesion')
      .send({ correoElectronico: correo, contrasena })
      .expect(200);
    expect(login.body).toMatchObject({
      rol: 'ADMINISTRATIVO',
      alcance: 'COMPLETA',
      csrfToken: expect.any(String) as string,
    });
    const { csrfToken } = login.body as { csrfToken: string };
    const listado = await panel
      .get('/admin/configuracion/umbrales')
      .expect(200);
    expect(listado.body).toMatchObject({
      items: expect.arrayContaining([
        expect.objectContaining({ tipo_umbral: 'CRAVING_ELEVADO', valor: 3 }),
      ]) as unknown,
    });

    await panel
      .patch('/admin/configuracion/umbrales/CRAVING_ELEVADO')
      .set('X-CSRF-Token', csrfToken)
      .send({
        valor_nuevo: 4,
        valor_anterior_esperado: 3,
        justificacion_cambio: 'Prueba de integración',
      })
      .expect(200)
      .expect({
        tipo_umbral: 'CRAVING_ELEVADO',
        valor_anterior: 3,
        valor_vigente: 4,
        unidad_medida: 'puntaje',
        cambio_aplicado: true,
      });
    const obsoleto = await panel
      .patch('/admin/configuracion/umbrales/CRAVING_ELEVADO')
      .set('X-CSRF-Token', csrfToken)
      .send({ valor_nuevo: 3, valor_anterior_esperado: 3 })
      .expect(409);
    expect(obsoleto.body).toMatchObject({
      codigo: 'CONFLICTO_CONCURRENCIA_UMBRAL',
      message: expect.any(String) as string,
    });

    const usuario = randomUUID();
    const flujo = randomUUID();
    const nodo = randomUUID();
    const fin = randomUUID();
    const regla = randomUUID();
    const sesion = randomUUID();
    const interaccion = randomUUID();
    await prisma.$transaction([
      prisma.$executeRaw`
        INSERT INTO usuario.usuarios (id_usuario, correo_electronico, contrasena_hash)
        VALUES (${usuario}::uuid, ${`${usuario}@example.invalid`}, ${hash})`,
      prisma.$executeRaw`
        INSERT INTO chat.tipo_nodo (nombre) VALUES ('PREGUNTA'), ('MENSAJE') ON CONFLICT (nombre) DO NOTHING`,
      prisma.$executeRaw`
        INSERT INTO chat.flujo_conversacion (id_flujo, nombre, modalidad, version, creado_por)
        VALUES (${flujo}::uuid, 'Flujo de integración', 'GRUPAL', 1, ${admin}::uuid)`,
      prisma.$executeRaw`
        INSERT INTO chat.nodos (id_nodo, id_flujo, id_tipo_nodo, contenido, creado_por, es_nodo_inicial, es_nodo_final, orden)
        SELECT ${nodo}::uuid, ${flujo}::uuid, id_tipo_nodo,
          '{"texto":"Deseo","entrada":{"tipo":"NUMERICO","obligatorio":true,"min":0,"max":10},"variable":{"codigo":"NIVEL_CRAVING"}}'::jsonb,
          ${admin}::uuid, true, false, 1 FROM chat.tipo_nodo WHERE nombre = 'PREGUNTA'
        UNION ALL
        SELECT ${fin}::uuid, ${flujo}::uuid, id_tipo_nodo, '{"texto":"Fin"}'::jsonb,
          ${admin}::uuid, false, true, 2 FROM chat.tipo_nodo WHERE nombre = 'MENSAJE'`,
      prisma.$executeRaw`
        INSERT INTO chat.reglas_validaciones (id_regla_validacion, tipo_dato, obligatorio, mensaje_error, operador_condicion, valor_esperado)
        VALUES (${regla}::uuid, 'NUMERICO', true, 'Revisa el rango', 'RANGO', '{"min":0,"max":10}')`,
      prisma.$executeRaw`
        INSERT INTO chat.reglas_nodos (id_flujo, id_nodo_origen, id_nodo_destino, id_regla_validacion, orden_evaluacion)
        VALUES (${flujo}::uuid, ${nodo}::uuid, ${fin}::uuid, ${regla}::uuid, 1)`,
      prisma.$executeRaw`
        INSERT INTO chat.sesiones (id_sesion, id_usuario, id_flujo_conversacional, version_arbol_utilizada, modalidad_activa, id_nodo_actual)
        VALUES (${sesion}::uuid, ${usuario}::uuid, ${flujo}::uuid, 1, 'GRUPAL', ${nodo}::uuid)`,
      prisma.$executeRaw`INSERT INTO chat.estado_sesiones (id_sesion) VALUES (${sesion}::uuid)`,
    ]);

    await expect(
      app.get(ProcesarRespuestaUseCase).execute(sesion, usuario, {
        id_interaccion: interaccion,
        id_nodo: nodo,
        secuencia: 1,
        tipo_entrada: 'NUMERICO',
        valor: 7,
        timestamp_interaccion: new Date().toISOString(),
        estado_conectividad: 'EN_LINEA',
      }),
    ).resolves.toMatchObject({ estado_sesion: 'COMPLETADA' });

    let entregado = false;
    const limite = Date.now() + 15_000;
    while (!entregado && Date.now() < limite) {
      const [fila] = await prisma.$queryRaw<{ estado: string }[]>`
        SELECT estado::text FROM chat.eventos_seguimiento WHERE id_sesion = ${sesion}::uuid`;
      entregado = fila?.estado === 'ENTREGADO';
      if (!entregado) await esperar(150);
    }
    expect(entregado).toBe(true);

    await expect(prisma.$queryRaw`
      SELECT s.estado_cierre::text, s.estado_unidad::text, v.valor_normalizado::float8 AS craving
      FROM seguimiento.sesiones_chat s JOIN seguimiento.variables_sesion v USING (id_sesion)
      WHERE s.id_sesion = ${sesion}::uuid AND v.id_interaccion = ${interaccion}::uuid
    `).resolves.toEqual([
      {
        estado_cierre: 'COMPLETADA',
        estado_unidad: 'SIN_CRONOGRAMA',
        craving: 3.8,
      },
    ]);
    await expect(prisma.$queryRaw`
      SELECT id_alerta FROM seguimiento.episodios_craving WHERE id_registro_origen = ${sesion}::uuid
    `).resolves.toEqual([]);
    await expect(prisma.$queryRaw`
      SELECT fuentes::text[] FROM seguimiento.cola_recalculo WHERE id_usuario = ${usuario}::uuid
    `).resolves.toEqual([{ fuentes: ['NUEVA_SESION_CHAT'] }]);
  }, 45_000);
});
