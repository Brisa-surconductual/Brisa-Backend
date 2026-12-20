import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../../prisma/prisma.service';
import { AdministrativoModule } from '../../src/modules/administrativo/administrativo.module';
import { ProcesoDiarioCron } from '../../src/modules/seguimiento/infrastructure/cron/proceso-diario.cron';
import { instalarFiltroGlobalDeBrisa } from '../support/excepciones-http';
import { crearActorConSesion } from './fixtures/actor-con-sesion';

const urlPruebas = process.env.RF142_TEST_DATABASE_URL;
const conPostgres = urlPruebas ? describe : describe.skip;

type Actor = Awaited<ReturnType<typeof crearActorConSesion>>;

/**
 * Regresión de RF-142: las alertas atendidas (RF-147) y resueltas (RF-68) deben
 * contarse en el listado sin cambiar lo que muestran las demás vistas.
 */
conPostgres('RF-142: categorías de alertas con PostgreSQL real', () => {
  jest.setTimeout(60_000);
  let propietario: PrismaService;
  let backend: PrismaService;
  let app: INestApplication;
  let admin: Actor;
  const cohorte = randomUUID();
  const cronograma = randomUUID();
  const unidad = randomUUID();

  /** Alertas de todas las categorías. */
  let mixto: string;
  /** Sin ningún otro dato de seguimiento que una alerta atendida. */
  let soloAtendida: string;
  /** Sin ningún otro dato de seguimiento que una alerta resuelta. */
  let soloResuelta: string;
  let sinDatos: string;

  const cravingActivo = randomUUID();
  const cravingAtendido = randomUUID();
  const inactividadAtendidaResuelta = randomUUID();
  const inactividadResuelta = randomUUID();
  const cravingSolo = randomUUID();
  const inactividadSola = randomUUID();

  const servidor = () => app.getHttpServer() as Parameters<typeof request>[0];
  const consultar = (ruta: string) =>
    request(servidor()).get(ruta).set('Cookie', admin.cookie);

  async function listado(query = '') {
    const respuesta = await consultar(
      `/admin/cohortes/${cohorte}/participantes/indicadores${query}`,
    ).expect(200);
    return (
      respuesta.body as {
        items: {
          codigo_participante: string;
          alertas_activas: number;
          alertas_atendidas: number;
          alertas_resueltas: number;
          tipos_alerta_activa: string[];
        }[];
      }
    ).items;
  }

  async function crearParticipante() {
    const alumno = await crearActorConSesion(
      app,
      propietario,
      'ESTUDIANTE',
      'RF-142',
    );
    await propietario.$executeRaw`
      INSERT INTO usuario.linea_base (id_usuario, entidad_educativa, programa_academico,
        semestre_cursado, nivel_academico, ciudad, fecha_inicio_consumo, motivo_inicio_consumo,
        fecha_ultimo_consumo, frecuencia_consumo)
      VALUES (${alumno.id}::uuid, 'Institución de prueba', 'Programa de prueba', 2, 'PREGRADO', 'Neiva',
        current_date - 365, 'CURIOSIDAD', current_date - 10, 4)`;
    await propietario.$executeRaw`
      INSERT INTO administrativo.cohorte_participantes (id_cohorte, id_usuario, estado, actualizado_por)
      VALUES (${cohorte}::uuid, ${alumno.id}::uuid, 'ACTIVO', ${admin.id}::uuid)`;
    const [{ codigo_participante }] = await propietario.$queryRaw<
      { codigo_participante: string }[]
    >`SELECT codigo_participante FROM administrativo.seudonimos_participante
      WHERE id_usuario = ${alumno.id}::uuid`;
    return { id: alumno.id, codigo: codigo_participante };
  }

  async function sembrarCraving(alerta: string, idUsuario: string) {
    await propietario.$executeRaw`
      INSERT INTO seguimiento.episodios_craving (id_alerta, id_usuario, origen, id_registro_origen,
        nivel, umbral, fecha_episodio, id_unidad_temporal, estado_unidad, version_regla, parametros_usados, referencia_datos_fuente)
      VALUES (${alerta}::uuid, ${idUsuario}::uuid, 'SOS', ${randomUUID()}::uuid, 4, 3, now(),
        ${unidad}::uuid, 'ASIGNADA', 'RF-63_v2.1', '{}', '{}')`;
  }

  async function sembrarInactividad(
    alerta: string,
    idUsuario: string,
    estado: 'ACTIVA' | 'RESUELTA',
  ) {
    await propietario.$executeRaw`
      INSERT INTO seguimiento.inactividad (id_alerta, id_usuario, estado_senal, dias_inactivo,
        fecha_ultima_interaccion, fecha_ultima_evaluacion, fecha_resolucion, umbral_usado,
        id_unidad_temporal, estado_unidad, version_regla, parametros_usados, referencia_datos_fuente)
      VALUES (${alerta}::uuid, ${idUsuario}::uuid, ${estado}::seguimiento.estado_senal_enum, 7,
        current_date - 8, current_date,
        CASE WHEN ${estado} = 'RESUELTA' THEN now() END, 7,
        ${unidad}::uuid, 'ASIGNADA', 'RF-68_v2.1', '{}', '{}')`;
  }

  async function atender(alerta: string) {
    await request(servidor())
      .post(`/admin/alertas/${alerta}/atender`)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .send({
        accion: 'MARCAR_ATENDIDA',
        motivo: 'Se contactó al participante.',
      })
      .expect(200);
  }

  beforeAll(async () => {
    const url = new URL(urlPruebas ?? '');
    if (
      url.hostname !== '127.0.0.1' ||
      !/^\/brisa_rf142_[a-z0-9_]+$/u.test(url.pathname)
    ) {
      throw new Error(
        'RF-142 requiere una base temporal brisa_rf142_* de localhost.',
      );
    }
    const previa = process.env.DATABASE_URL;
    try {
      process.env.DATABASE_URL = url.toString();
      propietario = new PrismaService();
      url.username = 'dev_backend';
      process.env.DATABASE_URL = url.toString();
      backend = new PrismaService();
    } finally {
      if (previa === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previa;
    }
    const modulo = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot({ global: true }),
        AdministrativoModule,
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(backend)
      .overrideProvider(ProcesoDiarioCron)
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
    await app.init();
    // La auditoría usa una segunda conexión con un plazo acotado.
    await Promise.all([
      backend.$executeRaw`SELECT 1`,
      backend.$executeRaw`SELECT 1`,
    ]);
    admin = await crearActorConSesion(
      app,
      propietario,
      'ADMINISTRATIVO',
      'RF-142',
    );

    await propietario.$executeRaw`
      INSERT INTO cronograma.cronogramas (id_cronograma, nombre_cronograma)
      VALUES (${cronograma}::uuid, ${'Cronograma RF-142 ' + cronograma})`;
    await propietario.$executeRaw`
      INSERT INTO cronograma.unidades_temporales
        (id_unidad_temporal, id_cronograma, nombre_unidad, orden_unidad, fecha_inicio, fecha_fin)
      VALUES (${unidad}::uuid, ${cronograma}::uuid, 'Unidad 1', 1, current_date - 17, current_date + 3)`;
    await propietario.$executeRaw`
      UPDATE cronograma.cronogramas SET estado = 'ACTIVO', fecha_activacion = now()
      WHERE id_cronograma = ${cronograma}::uuid`;
    await propietario.$executeRaw`
      INSERT INTO administrativo.cohortes
        (id_cohorte, nombre_cohorte, fecha_inicio_programa, fecha_fin_programa, id_cronograma, estado, creado_por)
      VALUES (${cohorte}::uuid, ${'Cohorte RF-142 ' + cohorte}, current_date - 17, current_date + 3,
        ${cronograma}::uuid, 'ACTIVA', ${admin.id}::uuid)`;

    const [a, b, c, d] = [
      await crearParticipante(),
      await crearParticipante(),
      await crearParticipante(),
      await crearParticipante(),
    ];
    [mixto, soloAtendida, soloResuelta, sinDatos] = [a, b, c, d].map(
      (p) => p.codigo,
    );

    await sembrarCraving(cravingActivo, a.id);
    await sembrarCraving(cravingAtendido, a.id);
    await sembrarInactividad(inactividadResuelta, a.id, 'RESUELTA');
    await sembrarInactividad(inactividadAtendidaResuelta, a.id, 'ACTIVA');
    await propietario.$executeRaw`
      INSERT INTO seguimiento.cierres_unidad (id_usuario, id_unidad_temporal, orden_unidad)
      VALUES (${a.id}::uuid, ${unidad}::uuid, 1)`;
    await sembrarCraving(cravingSolo, b.id);
    await sembrarInactividad(inactividadSola, c.id, 'RESUELTA');

    await atender(cravingAtendido);
    await atender(cravingSolo);
    await atender(inactividadAtendidaResuelta);
    await propietario.$executeRaw`
      UPDATE seguimiento.inactividad SET estado_senal = 'RESUELTA', fecha_resolucion = now()
      WHERE id_alerta = ${inactividadAtendidaResuelta}::uuid`;
  });

  afterAll(async () => {
    await app?.close();
    await backend?.$disconnect();
    await propietario?.$disconnect();
  });

  it('el listado pone cada alerta en una sola categoría y por participante', async () => {
    const filas = new Map(
      (await listado()).map((fila) => [
        fila.codigo_participante,
        [
          fila.alertas_activas,
          fila.alertas_atendidas,
          fila.alertas_resueltas,
          fila.tipos_alerta_activa,
        ],
      ]),
    );

    expect(Object.fromEntries(filas)).toEqual({
      [mixto]: [1, 2, 1, ['CRAVING_ELEVADO']],
      [soloAtendida]: [0, 1, 0, []],
      [soloResuelta]: [0, 0, 1, []],
      [sinDatos]: [0, 0, 0, []],
    });
  });

  it('ordena por alertas_atendidas y filtra con_alertas solo por las activas', async () => {
    const orden = await listado(
      '?orden_campo=alertas_atendidas&orden_direccion=DESC',
    );
    expect(orden.slice(0, 2).map((f) => f.codigo_participante)).toEqual([
      mixto,
      soloAtendida,
    ]);
    expect(
      (await listado('?con_alertas=true')).map((f) => f.codigo_participante),
    ).toEqual([mixto]);
  });

  it('la ficha y la bandeja siguen mostrando solo las alertas sin atender y vigentes', async () => {
    const ficha = await consultar(
      `/admin/participantes/${mixto}/perfil-seguimiento`,
    ).expect(200);
    expect(ficha.body).toMatchObject({
      alertas_activas: [{ id_alerta: cravingActivo }],
    });
    expect(
      (ficha.body as { alertas_activas: unknown[] }).alertas_activas,
    ).toHaveLength(1);

    const bandeja = await consultar(
      `/admin/cohortes/${cohorte}/alertas/pendientes`,
    ).expect(200);
    expect(bandeja.body).toMatchObject({
      total: 1,
      items: [{ id_alerta: cravingActivo, codigo_participante: mixto }],
    });
  });

  it('con solo atendidas o resueltas hay ficha sin alertas activas; sin datos sigue en 204', async () => {
    for (const codigo of [soloAtendida, soloResuelta]) {
      const ficha = await consultar(
        `/admin/participantes/${codigo}/perfil-seguimiento`,
      ).expect(200);
      expect(ficha.body).toMatchObject({
        codigo_participante: codigo,
        alertas_activas: [],
      });
    }
    await consultar(
      `/admin/participantes/${sinDatos}/perfil-seguimiento`,
    ).expect(204);
  });

  it('el historial y la exportación conservan todas las alertas', async () => {
    const historial = await consultar(
      `/admin/participantes/${mixto}/alertas`,
    ).expect(200);
    const { total, items } = historial.body as {
      total: number;
      items: { id_alerta: string; estado_resolucion: string }[];
    };
    expect(total).toBe(4);
    expect(
      Object.fromEntries(items.map((i) => [i.id_alerta, i.estado_resolucion])),
    ).toEqual({
      [cravingActivo]: 'PENDIENTE',
      [cravingAtendido]: 'ATENDIDA',
      [inactividadAtendidaResuelta]: 'ATENDIDA',
      [inactividadResuelta]: 'RESUELTA',
    });

    const csv = await consultar(
      `/admin/participantes/${mixto}/exportacion.csv`,
    ).expect(200);
    const [, fila] = csv.text.trim().split('\r\n');
    expect(fila.split(',').slice(-2)).toEqual(['4', '2']);
  });
});
