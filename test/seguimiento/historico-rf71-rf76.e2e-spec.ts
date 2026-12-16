import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../../prisma/prisma.service';
import { AdministrativoModule } from '../../src/modules/administrativo/administrativo.module';
import { DiarioModule } from '../../src/modules/diario/diario.module';
import {
  diaColombia,
  moverDia,
} from '../../src/modules/seguimiento/domain/consumo/frecuencia-consumo.calculador';
import { ProcesoDiarioCron } from '../../src/modules/seguimiento/infrastructure/cron/proceso-diario.cron';
import { crearActorConSesion } from '../administrativo/fixtures/actor-con-sesion';

const urlPruebas = process.env.RF71_TEST_DATABASE_URL;
const conPostgres = urlPruebas ? describe : describe.skip;

conPostgres('RF-71 y RF-76: GET /seguimiento/me/historico', () => {
  jest.setTimeout(60_000);
  let propietario: PrismaService;
  let backend: PrismaService;
  let app: INestApplication;
  let alumno: Awaited<ReturnType<typeof crearActorConSesion>>;
  let otro: typeof alumno;
  const cronograma = randomUUID();
  const cohorte = randomUUID();
  const unidades = Array.from({ length: 4 }, () => randomUUID());
  // Unidad 1 cerrada, 2 terminada sin cierre, 3 en curso y 4 futura.
  const inicio = moverDia(diaColombia(new Date()), -17);

  const consultar = (query: Record<string, string>, cookie = alumno.cookie) =>
    request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/seguimiento/me/historico')
      .query(query)
      .set('Cookie', cookie);

  beforeAll(async () => {
    const url = new URL(urlPruebas ?? '');
    if (
      url.hostname !== '127.0.0.1' ||
      !/^\/brisa_rf71_[a-z0-9_]+$/u.test(url.pathname)
    ) {
      throw new Error(
        'RF-71 requiere una base temporal brisa_rf71_* de localhost.',
      );
    }
    const previa = process.env.DATABASE_URL;
    try {
      process.env.DATABASE_URL = url.toString();
      propietario = new PrismaService();
      // El endpoint se prueba con los permisos del usuario del backend.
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
        DiarioModule,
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
    await app.init();

    const admin = await crearActorConSesion(
      app,
      propietario,
      'ADMINISTRATIVO',
      'RF-71',
    );
    alumno = await crearActorConSesion(app, propietario, 'ESTUDIANTE', 'RF-71');
    otro = await crearActorConSesion(app, propietario, 'ESTUDIANTE', 'RF-71');
    await propietario.$executeRaw`
      INSERT INTO cronograma.cronogramas (id_cronograma, nombre_cronograma)
      VALUES (${cronograma}::uuid, ${'Cronograma RF-71 ' + cronograma})`;
    for (const [i, unidad] of unidades.entries()) {
      await propietario.$executeRaw`
        INSERT INTO cronograma.unidades_temporales
          (id_unidad_temporal, id_cronograma, nombre_unidad, orden_unidad, fecha_inicio, fecha_fin)
        VALUES (${unidad}::uuid, ${cronograma}::uuid, ${'Semana ' + (i + 1)}, ${i + 1},
          ${moverDia(inicio, 7 * i)}::date, ${moverDia(inicio, 7 * i + 6)}::date)`;
    }
    await propietario.$executeRaw`
      UPDATE cronograma.cronogramas SET estado = 'ACTIVO', fecha_activacion = now()
      WHERE id_cronograma = ${cronograma}::uuid`;
    await propietario.$executeRaw`
      INSERT INTO administrativo.cohortes
        (id_cohorte, nombre_cohorte, fecha_inicio_programa, fecha_fin_programa, id_cronograma, estado, creado_por)
      VALUES (${cohorte}::uuid, ${'Cohorte RF-71 ' + cohorte}, ${inicio}::date, ${moverDia(inicio, 27)}::date,
        ${cronograma}::uuid, 'ACTIVA', ${admin.id}::uuid)`;
    for (const { id } of [alumno, otro]) {
      await propietario.$executeRaw`
        INSERT INTO usuario.linea_base (id_usuario, entidad_educativa, programa_academico,
          semestre_cursado, nivel_academico, ciudad, fecha_inicio_consumo, motivo_inicio_consumo,
          fecha_ultimo_consumo, frecuencia_consumo)
        VALUES (${id}::uuid, 'Institución de prueba', 'Programa de prueba', 2, 'PREGRADO', 'Neiva',
          ${moverDia(inicio, -365)}::date, 'CURIOSIDAD', ${inicio}::date, 4)`;
      await propietario.$executeRaw`
        INSERT INTO administrativo.cohorte_participantes (id_cohorte, id_usuario, estado, actualizado_por)
        VALUES (${cohorte}::uuid, ${id}::uuid, 'ACTIVO', ${admin.id}::uuid)`;
    }
    await sembrar();
  });

  async function sembrarAdherencia(
    unidad: string,
    valor: number,
    tipo: 'PROVISIONAL' | 'DEFINITIVO',
  ) {
    await propietario.$executeRaw`
      INSERT INTO seguimiento.adherencia_global (id_usuario, id_unidad_temporal, indice,
        componente_chat, causa_diario, causa_gamificacion, causa_notificaciones,
        pesos_efectivos, tipo_valor, version_regla, parametros_usados, referencia_datos_fuente, timestamp_calculo)
      VALUES (${alumno.id}::uuid, ${unidad}::uuid, ${valor}, ${valor}, 'FUENTE_NO_DISPONIBLE',
        'FUENTE_NO_DISPONIBLE', 'FUENTE_NO_DISPONIBLE', '{"chat":1}',
        ${tipo}::seguimiento.tipo_valor_enum, 'RF-67_v2.1', '{}', '{}', now())`;
  }

  async function sembrar() {
    const [cerrada, , actual] = unidades;
    await sembrarAdherencia(cerrada, 80.5, 'DEFINITIVO');
    await sembrarAdherencia(actual, 71.9, 'PROVISIONAL');
    await propietario.$executeRaw`
      INSERT INTO seguimiento.puntajes_progreso (id_usuario, id_unidad_temporal, puntaje,
        pesos_utilizados, tabla_puntaje_utilizada, version_regla, parametros_usados, referencia_datos_fuente, timestamp_calculo)
      VALUES (${alumno.id}::uuid, ${cerrada}::uuid, 68, '{}', '{}', 'RF-69_v2.0', '{}', '{}', now())`;
    await propietario.$executeRaw`
      INSERT INTO seguimiento.niveles_progreso (id_usuario, id_unidad_temporal, nivel, puntaje,
        rangos_aplicados, version_regla, parametros_usados, referencia_datos_fuente, timestamp_calculo)
      VALUES (${alumno.id}::uuid, ${cerrada}::uuid, 'AVANZADO', 68, '[]', 'RF-70_v1.2', '{}', '{}', now())`;
    await propietario.$executeRaw`
      INSERT INTO seguimiento.cierres_unidad (id_usuario, id_unidad_temporal, orden_unidad)
      VALUES (${alumno.id}::uuid, ${cerrada}::uuid, 1)`;
    await propietario.$executeRaw`
      INSERT INTO seguimiento.craving_unidad (id_usuario, id_unidad_temporal, promedio, tendencia, causa_tendencia,
        n_chat, total_registros, version_regla, parametros_usados, referencia_datos_fuente, timestamp_calculo)
      VALUES (${alumno.id}::uuid, ${cerrada}::uuid, 2.75, 'NO_CALCULADA', 'PERIODO_SIN_REFERENCIA',
        1, 1, 'RF-62_v1.1', '{}', '{}', now())`;
    await propietario.$executeRaw`
      INSERT INTO seguimiento.frecuencias_unidad (id_usuario, id_unidad_temporal, promedio,
        dias_con_reporte, estado_calculo, version_regla, parametros_usados, referencia_datos_fuente, timestamp_calculo)
      VALUES (${alumno.id}::uuid, ${cerrada}::uuid, 12.5, 5, 'CALCULADA', 'RF-57_v1.3', '{}', '{}', now())`;
    await propietario.$executeRaw`
      INSERT INTO seguimiento.distribuciones_emocionales (id_usuario, periodo_agrupacion, periodo_referencia,
        distribucion, estado_predominante, total_entradas, version_regla, parametros_usados,
        referencia_datos_fuente, timestamp_calculo)
      VALUES (${alumno.id}::uuid, 'POR_UNIDAD_CRONOGRAMA', ${cerrada},
        '[{"categoria":"ANSIOSO","n_entradas":3,"porcentaje":60},{"categoria":"NEUTRO","n_entradas":2,"porcentaje":40}]',
        ARRAY['ANSIOSO'], 5, 'RF-61_v1.1', '{}', '{}', now())`;
  }

  afterAll(async () => {
    await app?.close();
    await backend?.$disconnect();
    await propietario?.$disconnect();
  });

  it('entrega las unidades en orden, cerrada y abiertas, sin la futura', async () => {
    const res = await consultar({ indicador: 'ADHERENCIA' }).expect(200);
    expect(res.body).toMatchObject({
      indicador: 'ADHERENCIA',
      mensaje: null,
      unidades: [
        {
          id_unidad_temporal: unidades[0],
          orden_unidad: 1,
          nombre_unidad: 'Semana 1',
          fecha_inicio_unidad: inicio,
          fecha_fin_unidad: moverDia(inicio, 6),
          valor: 80.5,
          tipo_valor: 'DEFINITIVO',
          estado: 'CALCULADA',
        },
        {
          orden_unidad: 2,
          valor: null,
          estado: 'NO_CALCULADA',
          causa: 'CIERRE_PENDIENTE',
        },
        { orden_unidad: 3, valor: 71.9, tipo_valor: 'PROVISIONAL' },
      ],
    });
    expect((res.body as { unidades: unknown[] }).unidades).toHaveLength(3);
  });

  it.each([
    ['CONSUMO', { valor: 12.5, tendencia: 'NO_CALCULADA' }],
    ['CRAVING', { valor: 2.75 }],
    ['PROGRESO', { valor: 68, nivel: 'AVANZADO', sin_participacion: false }],
    [
      'ESTADO_EMOCIONAL',
      {
        valor: null,
        estado: 'CALCULADA',
        estados_predominantes: [{ codigo: 'ANSIOSO', etiqueta: 'Ansioso' }],
        distribucion: [
          { codigo: 'ANSIOSO', etiqueta: 'Ansioso', porcentaje: 60 },
          { codigo: 'NEUTRO', etiqueta: 'Neutro', porcentaje: 40 },
        ],
      },
    ],
  ])('%s lee lo guardado de la unidad cerrada', async (indicador, esperado) => {
    const res = await consultar({ indicador }).expect(200);
    expect((res.body as { unidades: unknown[] }).unidades[0]).toMatchObject(
      esperado,
    );
  });

  it('ultimas recorta a las más recientes', async () => {
    const res = await consultar({
      indicador: 'ADHERENCIA',
      ultimas: '1',
    }).expect(200);
    expect(res.body).toMatchObject({ unidades: [{ orden_unidad: 3 }] });
  });

  it('cada estudiante solo ve lo suyo; sin datos responde vacío', async () => {
    const res = await consultar(
      { indicador: 'ADHERENCIA' },
      otro.cookie,
    ).expect(200);
    expect(res.body).toEqual({
      indicador: 'ADHERENCIA',
      unidades: [],
      mensaje: 'Aún no hay métricas históricas disponibles.',
    });
  });

  it('sin cronograma ni cierres responde vacío', async () => {
    const nuevo = await crearActorConSesion(
      app,
      propietario,
      'ESTUDIANTE',
      'RF-71',
    );
    const res = await consultar({ indicador: 'PROGRESO' }, nuevo.cookie).expect(
      200,
    );
    expect(res.body).toMatchObject({ unidades: [] });
  });

  // Va al final: agrega un cierre que cambia el histórico del alumno.
  it('conserva primero las cerradas de un cronograma anterior', async () => {
    const anterior = randomUUID();
    const unidadAnterior = randomUUID();
    await propietario.$executeRaw`
      INSERT INTO cronograma.cronogramas (id_cronograma, nombre_cronograma)
      VALUES (${anterior}::uuid, ${'Anterior RF-71 ' + anterior})`;
    await propietario.$executeRaw`
      INSERT INTO cronograma.unidades_temporales
        (id_unidad_temporal, id_cronograma, nombre_unidad, orden_unidad, fecha_inicio, fecha_fin)
      VALUES (${unidadAnterior}::uuid, ${anterior}::uuid, 'Semana anterior', 9,
        ${moverDia(inicio, -70)}::date, ${moverDia(inicio, -64)}::date)`;
    await propietario.$executeRaw`
      INSERT INTO seguimiento.cierres_unidad (id_usuario, id_unidad_temporal, orden_unidad)
      VALUES (${alumno.id}::uuid, ${unidadAnterior}::uuid, 9)`;
    const res = await consultar({ indicador: 'ADHERENCIA' }).expect(200);
    expect(res.body).toMatchObject({
      unidades: [
        {
          id_unidad_temporal: unidadAnterior,
          fecha_inicio_unidad: moverDia(inicio, -70),
          tipo_valor: 'DEFINITIVO',
          estado: 'NO_CALCULADA',
        },
        { id_unidad_temporal: unidades[0] },
        { id_unidad_temporal: unidades[1] },
        { id_unidad_temporal: unidades[2] },
      ],
    });
  });
});
