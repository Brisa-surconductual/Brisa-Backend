import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../../prisma/prisma.service';
import { AdministrativoModule } from '../../src/modules/administrativo/administrativo.module';
import { ESTADOS_ENTREGA } from '../../src/modules/notificaciones/domain/enums/estado-entrega.enum';
import { crearActorConSesion } from '../administrativo/fixtures/actor-con-sesion';
import { instalarFiltroGlobalDeBrisa } from '../support/excepciones-http';

/**
 * RF-165, integración con PostgreSQL local (base brisa_rf165_*). Solo corre con
 * RF165_TEST_DATABASE_URL. Siembra historial en un periodo lejano y compara los
 * totales de la ruta con un conteo directo sobre la tabla.
 */
const url = process.env.RF165_TEST_DATABASE_URL;
const conBd = url ? describe : describe.skip;

const PERIODO = { fecha_inicio: '2001-03-01', fecha_fin: '2001-03-02' };
// Límites del periodo en UTC (hora de Colombia, UTC-5).
const DESDE = '2001-03-01T05:00:00.000Z';
const HASTA = '2001-03-03T05:00:00.000Z';

type Actor = Awaited<ReturnType<typeof crearActorConSesion>>;
type Conteo = { clave: string; cantidad: number };
type Totales = {
  total: number;
  por_estado: Record<string, number>;
  por_causa: Record<string, number>;
  por_tipo: Record<string, number>;
};

const comoMapa = (filas: Conteo[]) =>
  Object.fromEntries(filas.map((f) => [f.clave, f.cantidad]));

conBd('RF-165: trazabilidad frente al historial (PostgreSQL)', () => {
  jest.setTimeout(120_000);
  const original = process.env.DATABASE_URL;
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: Actor;
  let estudiante: Actor;

  const consultar = (actor: Actor) =>
    request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/admin/notificaciones/trazabilidad')
      .query(PERIODO)
      .set('Cookie', actor.cookie);

  const sembrar = (
    estado: string,
    causa: string | null,
    creadoEn: string,
  ) => prisma.$executeRaw`
    INSERT INTO notificaciones.historial
      (id_notificacion, id_usuario, rol_destinatario, tipo_mensaje, texto,
       evento, id_evento, estado_entrega, causa, creado_en)
    VALUES (${randomUUID()}::uuid, ${estudiante.id}::uuid, 'ESTUDIANTE',
      'RECORDATORIO_USO', 'texto de prueba', 'INACTIVIDAD_DIARIA',
      ${randomUUID()}, ${estado}::notificaciones.estado_entrega_enum, ${causa},
      ${creadoEn}::timestamptz)`;

  beforeAll(async () => {
    const destino = new URL(url as string);
    if (
      destino.hostname !== '127.0.0.1' ||
      !destino.pathname.startsWith('/brisa_rf165_')
    ) {
      throw new Error('Esta prueba requiere una base brisa_rf165_ local.');
    }
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    const modulo = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot({ global: true }),
        AdministrativoModule,
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();
    app = modulo.createNestApplication({ logger: false });
    app.use(cookieParser());
    instalarFiltroGlobalDeBrisa(app);
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();

    admin = await crearActorConSesion(app, prisma, 'ADMINISTRATIVO', 'RF-165');
    estudiante = await crearActorConSesion(app, prisma, 'ESTUDIANTE', 'RF-165');

    // Bordes del periodo: dos filas dentro y dos justo fuera.
    await sembrar('PENDIENTE', null, DESDE);
    await sembrar(
      'NO_ENVIADA',
      'SIN_MENSAJE_DISPONIBLE',
      '2001-03-03T04:59:59.999Z',
    );
    await sembrar('PENDIENTE', null, '2001-03-01T04:59:59.999Z');
    await sembrar('PENDIENTE', null, HASTA);
    await sembrar('GENERADA', null, '2001-03-02T12:00:00.000Z');
    // Entregada tras esperar: conserva la causa, que no debe contarse.
    await sembrar('PENDIENTE', 'FRANJA_HORARIA', '2001-03-02T13:00:00.000Z');
    await prisma.$executeRaw`
      UPDATE notificaciones.historial
      SET estado_entrega = 'ENTREGADA', entregado_en = now()
      WHERE id_usuario = ${estudiante.id}::uuid AND causa = 'FRANJA_HORARIA'`;
  });

  afterAll(async () => {
    // Se borra el estudiante (su historial cae en cascada). El administrativo se
    // queda: la bitácora es inmutable y lo referencia; la base es desechable.
    if (prisma && estudiante) {
      await prisma.$executeRaw`DELETE FROM usuario.sesiones WHERE id_usuario = ${estudiante.id}::uuid`;
      await prisma.$executeRaw`DELETE FROM usuario.usuarios WHERE id_usuario = ${estudiante.id}::uuid`;
      await prisma.$executeRaw`DELETE FROM usuario.consentimientos WHERE motivo_invalidacion = 'Prueba RF-165'`;
    }
    await app?.close();
    await prisma?.$disconnect();
    if (original === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = original;
  });

  it('los totales coinciden con el conteo directo del historial', async () => {
    const respuesta = await consultar(admin).expect(200);
    const totales = respuesta.body as Totales;

    const porEstado = await prisma.$queryRaw<Conteo[]>`
      SELECT estado_entrega::text AS clave, count(*)::int AS cantidad
      FROM notificaciones.historial
      WHERE creado_en >= ${DESDE}::timestamptz AND creado_en < ${HASTA}::timestamptz
      GROUP BY 1`;
    const porCausa = await prisma.$queryRaw<Conteo[]>`
      SELECT causa AS clave, count(*)::int AS cantidad
      FROM notificaciones.historial
      WHERE creado_en >= ${DESDE}::timestamptz AND creado_en < ${HASTA}::timestamptz
        AND causa IS NOT NULL AND estado_entrega <> 'ENTREGADA'
      GROUP BY 1`;
    const porTipo = await prisma.$queryRaw<Conteo[]>`
      SELECT tipo_mensaje::text AS clave, count(*)::int AS cantidad
      FROM notificaciones.historial
      WHERE creado_en >= ${DESDE}::timestamptz AND creado_en < ${HASTA}::timestamptz
      GROUP BY 1`;

    expect(totales.total).toBe(porEstado.reduce((s, f) => s + f.cantidad, 0));
    expect(totales.por_estado).toEqual({
      ...Object.fromEntries(ESTADOS_ENTREGA.map((estado) => [estado, 0])),
      ...comoMapa(porEstado),
    });
    expect(totales.por_causa).toEqual(comoMapa(porCausa));
    expect(totales.por_tipo).toEqual(comoMapa(porTipo));
    expect(totales.total).toBeGreaterThanOrEqual(4);
    expect(JSON.stringify(totales)).not.toContain(estudiante.id);
  });

  it('un estudiante no puede consultar', async () => {
    await consultar(estudiante).expect(403);
  });
});
