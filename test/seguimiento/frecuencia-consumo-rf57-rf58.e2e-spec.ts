import type { INestApplication } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../../prisma/prisma.service';
import { SesionesProgramadasPort } from '../../src/modules/seguimiento/application/ports/fuentes-adherencia.port';
import { ConsumoRepository } from '../../src/modules/seguimiento/application/ports/consumo.repository';
import { ProcesarRecalculoUseCase } from '../../src/modules/seguimiento/application/use-cases/procesar-recalculo.use-case';
import {
  diaColombia,
  moverDia,
} from '../../src/modules/seguimiento/domain/consumo/frecuencia-consumo.calculador';
import { SeguimientoModule } from '../../src/modules/seguimiento/seguimiento.module';
import { SessionCookieConfig } from '../../src/modules/usuarios/application/ports/session-cookie-config';
import { SessionTokenHasher } from '../../src/modules/usuarios/application/ports/session-token-hasher';

const urlPruebas = process.env.RF57_TEST_DATABASE_URL;
const conPostgres = urlPruebas ? describe : describe.skip;
const hoy = diaColombia(new Date());
const ruta = '/seguimiento/me/frecuencia-consumo';
const fecha = (dia: string, hora = '12:00:00') =>
  new Date(`${dia}T${hora}-05:00`);

conPostgres('RF-57 / RF-58 (PostgreSQL y HTTP)', () => {
  let prisma: PrismaService;
  let backend: PrismaService;
  let app: INestApplication;
  let api: string;
  const cronograma = randomUUID();
  const anterior = randomUUID();
  const actual = randomUUID();
  const flujo = randomUUID();
  const nodo = randomUUID();

  beforeAll(async () => {
    const url = new URL(urlPruebas!);
    if (
      url.hostname !== '127.0.0.1' ||
      !/^\/brisa_rf57_[a-z0-9_]+$/u.test(url.pathname)
    ) {
      throw new Error(
        'La integración RF-57 requiere PostgreSQL local desechable.',
      );
    }
    const previa = process.env.DATABASE_URL;
    try {
      process.env.DATABASE_URL = url.toString();
      prisma = new PrismaService();
      url.username = 'dev_backend';
      process.env.DATABASE_URL = url.toString();
      backend = new PrismaService();
    } finally {
      if (previa === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previa;
    }
    await prisma.$executeRaw`SELECT 1`;
    await backend.$executeRaw`SELECT 1`;
    const modulo = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot({ global: true }),
        SeguimientoModule,
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(backend)
      // Adherencia consulta a Chat, que este montaje no incluye.
      .overrideProvider(SesionesProgramadasPort)
      .useValue({
        obtener: () => Promise.resolve({ unidades: [], cierresChat: [] }),
      })
      .compile();
    app = modulo.createNestApplication();
    app.use(cookieParser());
    await app.listen(0, '127.0.0.1');
    api = await app.getUrl();
  }, 45_000);

  afterAll(async () => {
    await app?.close();
    await backend?.$disconnect();
    await prisma?.$disconnect();
  });

  async function crearActor(rol: 'ADMINISTRATIVO' | 'ESTUDIANTE') {
    const id = randomUUID();
    const token = randomUUID();
    const hasher = app.get(SessionTokenHasher);
    const tokenHash = await hasher.hash(token);
    const csrfHash = await hasher.hash(randomUUID());
    await prisma.$transaction([
      prisma.$executeRaw`
        INSERT INTO usuario.usuarios (id_usuario, correo_electronico, contrasena_hash, rol)
        VALUES (${id}::uuid, ${`${id}@example.invalid`}, ${tokenHash}, ${rol}::usuario.rol_enum)`,
      prisma.$executeRaw`
        INSERT INTO usuario.sesiones (id_usuario, token_hash, csrf_token_hash, alcance_sesion)
        VALUES (${id}::uuid, ${tokenHash}, ${csrfHash}, 'COMPLETA')`,
    ]);
    return {
      id,
      cookie: `${app.get(SessionCookieConfig).obtenerNombreCookie()}=${token}`,
    };
  }

  async function prepararPrograma(admin: string, estudiante: string) {
    const inicio = moverDia(hoy, -9);
    await prisma.$transaction([
      prisma.$executeRaw`
        INSERT INTO cronograma.cronogramas (id_cronograma, nombre_cronograma, estado, fecha_activacion)
        VALUES (${cronograma}::uuid, 'RF-57 local', 'ACTIVO', ${fecha(inicio, '00:00:00')})`,
      prisma.$executeRaw`
        INSERT INTO cronograma.unidades_temporales (id_unidad_temporal, id_cronograma, nombre_unidad, orden_unidad, fecha_inicio, fecha_fin)
        VALUES (${anterior}::uuid, ${cronograma}::uuid, 'Semana 1', 1, ${inicio}::date, ${moverDia(hoy, -3)}::date),
               (${actual}::uuid, ${cronograma}::uuid, 'Semana 2', 2, ${moverDia(hoy, -2)}::date, ${moverDia(hoy, 4)}::date)`,
      prisma.$executeRaw`
        INSERT INTO cronograma.cronogramas_usuario (id_usuario, id_cronograma, fecha_inicio_usuario)
        VALUES (${estudiante}::uuid, ${cronograma}::uuid, ${fecha(inicio, '00:00:00')})`,
      prisma.$executeRaw`
        INSERT INTO usuario.linea_base (id_usuario, entidad_educativa, programa_academico,
          semestre_cursado, nivel_academico, ciudad, fecha_inicio_consumo, motivo_inicio_consumo, fecha_ultimo_consumo, frecuencia_consumo)
        VALUES (${estudiante}::uuid, 'Institución de prueba', 'Programa de prueba', 2, 'PREGRADO', 'Neiva',
          ${moverDia(hoy, -365)}::date, 'CURIOSIDAD', ${inicio}::date, 10)`,
      prisma.$executeRaw`INSERT INTO chat.tipo_nodo (nombre) VALUES ('PREGUNTA') ON CONFLICT (nombre) DO NOTHING`,
      prisma.$executeRaw`
        INSERT INTO chat.flujo_conversacion (id_flujo, nombre, modalidad, version, creado_por)
        VALUES (${flujo}::uuid, 'RF-57 local', 'GRUPAL', 1, ${admin}::uuid)`,
      prisma.$executeRaw`
        INSERT INTO chat.nodos (id_nodo, id_flujo, id_tipo_nodo, contenido, creado_por)
        SELECT ${nodo}::uuid, ${flujo}::uuid, id_tipo_nodo, '{"texto":"Prueba"}', ${admin}::uuid
        FROM chat.tipo_nodo WHERE nombre = 'PREGUNTA'`,
    ]);
  }

  async function registrar(
    usuario: string,
    unidad: string,
    dia: string,
    hora: string,
    valor: number,
    opciones: { unidadFlujo?: string; recibida?: Date } = {},
  ) {
    const sesion = randomUUID();
    const interaccion = randomUUID();
    const capturada = fecha(dia, hora);
    // Sin red, el servidor la recibe después de capturada.
    const recibida = opciones.recibida ?? capturada;
    const unidadFlujo = opciones.unidadFlujo ?? null;
    await prisma.$transaction([
      prisma.$executeRaw`
        INSERT INTO chat.sesiones (id_sesion, id_usuario, id_flujo_conversacional, version_arbol_utilizada,
          modalidad_activa, id_nodo_actual, fecha_inicio, fecha_ultima_interaccion)
        VALUES (${sesion}::uuid, ${usuario}::uuid, ${flujo}::uuid, 1, 'GRUPAL', ${nodo}::uuid, ${capturada}, ${capturada})`,
      prisma.$executeRaw`
        INSERT INTO chat.interacciones (id_interaccion, id_sesion, id_nodo, secuencia, timestamp_interaccion, fecha_creacion)
        VALUES (${interaccion}::uuid, ${sesion}::uuid, ${nodo}::uuid, 1, ${capturada}, ${recibida})`,
      prisma.$executeRaw`
        INSERT INTO seguimiento.sesiones_chat (id_sesion, id_usuario, tipo_sesion, estado_cierre, origen,
          modalidad, fecha_inicio, fecha_fin, id_unidad_temporal, estado_unidad, total_variables, id_unidad_flujo)
        VALUES (${sesion}::uuid, ${usuario}::uuid, 'REGULAR', 'COMPLETADA', 'CIERRE_SESION',
          'GRUPAL', ${capturada}, ${capturada}, ${unidad}::uuid, 'ASIGNADA', 1, ${unidadFlujo}::uuid)`,
      prisma.$executeRaw`
        INSERT INTO seguimiento.variables_sesion (id_interaccion, id_sesion, id_usuario, codigo_variable, valor, fuera_de_rango,
          timestamp_interaccion, fecha_creacion_origen, fecha_dia_local, estado_etiquetado, id_unidad_temporal, estado_unidad)
        VALUES (${interaccion}::uuid, ${sesion}::uuid, ${usuario}::uuid, 'FRECUENCIA_VAPEO', ${String(valor)}::jsonb,
          ${valor > 50}, ${capturada}, ${recibida}, ${dia}::date, 'PENDIENTE_PERFIL', ${unidad}::uuid, 'ASIGNADA')`,
    ]);
    return sesion;
  }

  it('calcula desde la cola, guarda las clasificaciones y consulta solo el usuario de sesión', async () => {
    const admin = await crearActor('ADMINISTRATIVO');
    const alumno = await crearActor('ESTUDIANTE');
    const otro = await crearActor('ESTUDIANTE');
    await prepararPrograma(admin.id, alumno.id);
    const antigua = moverDia(hoy, -5);
    const reciente = moverDia(hoy, -2);
    await registrar(alumno.id, anterior, antigua, '09:00:00', 5);
    await registrar(alumno.id, actual, reciente, '09:00:00', 6);
    const cero = await registrar(alumno.id, actual, reciente, '12:00:00', 0);
    await registrar(alumno.id, actual, moverDia(hoy, -1), '12:00:00', 4);
    const fuera = await registrar(alumno.id, actual, hoy, '00:00:00', 75);
    await backend.$executeRaw`
      SELECT seguimiento.fn_encolar_recalculo(${alumno.id}::uuid, 'NUEVA_SESION_CHAT', ${fuera}::uuid, interval '0 seconds')`;

    const antes = await request(api)
      .get(ruta)
      .set('Cookie', alumno.cookie)
      .expect(200);
    expect(antes.body).toMatchObject({
      total_dias_reportados: 0,
      fecha_ultimo_calculo: null,
      frecuencia_unidad: { estado: 'NO_CALCULADA' },
    });
    // La asignación del cronograma dejó un evento en espera: se da por cumplida.
    await prisma.$executeRaw`
      UPDATE seguimiento.cola_recalculo SET disponible_desde = now() WHERE id_usuario = ${alumno.id}::uuid`;
    await expect(
      app.get(ProcesarRecalculoUseCase).procesarSiguiente(),
    ).resolves.toBe(true);

    const vigente = await request(api)
      .get(ruta)
      .set('Cookie', alumno.cookie)
      .expect(200);
    expect(vigente.body).toMatchObject({
      frecuencia_unidad: {
        id_unidad_temporal: actual,
        nombre_unidad: 'Semana 2',
        promedio: 2,
        dias_reportados: 2,
        dias_sin_reporte: 1,
        estado: 'CALCULADA',
      },
      historial_unidades: [
        {
          id_unidad_temporal: anterior,
          orden_unidad: 1,
          promedio: 5,
          estado: 'CALCULADA',
        },
      ],
      total_dias_reportados: 3,
      tendencia: {
        valor: 'REDUCCION',
        variacion_porcentual: -60,
        origen_referencia: 'UNIDAD_ANTERIOR',
        causa: null,
      },
      advertencias: ['REGISTROS_EXCLUIDOS_POR_RANGO'],
      tipo_valor: 'PROVISIONAL',
      estado_indicador: 'ACTUALIZADO',
    });
    const { frecuencias_diarias: dias, fecha_ultimo_calculo: calculadaEn } =
      vigente.body as {
        frecuencias_diarias: unknown[];
        fecha_ultimo_calculo: string;
      };
    expect(dias).toHaveLength(14);
    expect(dias).toContainEqual({
      fecha: reciente,
      valor: 0,
      tipo_reporte: 'EXPLICITO_CERO',
      id_sesion: cero,
    });
    expect(dias).toContainEqual({
      fecha: hoy,
      valor: null,
      tipo_reporte: 'NO_REPORTADO',
      id_sesion: null,
    });

    const historico = await request(api)
      .get(ruta)
      .query({ id_unidad_temporal: anterior })
      .set('Cookie', alumno.cookie)
      .expect(200);
    expect(historico.body).toMatchObject({
      tipo_valor: 'DEFINITIVO',
      fecha_ultimo_calculo: calculadaEn,
      tendencia: {
        valor: 'REDUCCION',
        variacion_porcentual: -50,
        origen_referencia: 'LINEA_BASE',
      },
    });
    await expect(prisma.$queryRaw`
      SELECT estado::text FROM seguimiento.cola_recalculo WHERE id_usuario = ${alumno.id}::uuid
    `).resolves.toEqual([{ estado: 'COMPLETADO' }]);
    await expect(prisma.$queryRaw`
      SELECT proximo_cierre FROM seguimiento.agenda_cierres WHERE id_usuario = ${alumno.id}::uuid
    `).resolves.toEqual([
      { proximo_cierre: fecha(moverDia(hoy, 5), '00:00:00') },
    ]);
    const auditoria = await prisma.$queryRaw<
      Array<{ excluidos: { valor: number; id_interaccion: string }[] }>
    >`
      SELECT indicadores_procesados->0->'excluidos' AS excluidos FROM seguimiento.bitacora_recalculo
      WHERE id_usuario = ${alumno.id}::uuid AND tipo_proceso = 'RECALCULO'`;
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0].excluidos).toHaveLength(1);
    const [excluido] = auditoria[0].excluidos;
    expect(excluido.valor).toBe(75);
    expect(typeof excluido.id_interaccion).toBe('string');

    const sinUnidad = await request(api)
      .get(ruta)
      .set('Cookie', otro.cookie)
      .expect(200);
    expect(sinUnidad.body).toMatchObject({
      frecuencia_unidad: null,
      total_dias_reportados: 0,
      advertencias: [],
    });
    const ajena = await request(api)
      .get(ruta)
      .query({ id_unidad_temporal: actual })
      .set('Cookie', otro.cookie)
      .expect(404);
    expect(ajena.body).toMatchObject({
      codigo: 'UNIDAD_TEMPORAL_NO_ENCONTRADA',
    });
    const prohibida = await request(api)
      .get(ruta)
      .set('Cookie', admin.cookie)
      .expect(403);
    expect(prohibida.body).toMatchObject({ codigo: 'ROL_NO_PERMITIDO' });
    const anonima = await request(api).get(ruta).expect(401);
    expect(anonima.body).toMatchObject({ codigo: 'NO_AUTENTICADO' });
  }, 45_000);

  it('marca la unidad terminada con la hora de captura y la hora de fin de la unidad', async () => {
    // Usa el programa que dejó la prueba anterior.
    const tarde = await crearActor('ESTUDIANTE');
    // Empezó a las 15:00: su unidad termina a las 15:00 del día siguiente al último.
    await prisma.$executeRaw`
      INSERT INTO cronograma.cronogramas_usuario (id_usuario, id_cronograma, fecha_inicio_usuario)
      VALUES (${tarde.id}::uuid, ${cronograma}::uuid, ${fecha(moverDia(hoy, -9), '15:00:00')})`;
    const enUnidad = { unidadFlujo: actual };
    await registrar(
      tarde.id,
      actual,
      moverDia(hoy, 5),
      '10:00:00',
      3,
      enUnidad,
    );
    await registrar(tarde.id, actual, moverDia(hoy, 4), '20:00:00', 4, {
      ...enUnidad,
      recibida: fecha(moverDia(hoy, 7), '08:00:00'),
    });
    await registrar(tarde.id, actual, moverDia(hoy, 5), '11:00:00', 7);

    await registrar(
      tarde.id,
      actual,
      moverDia(hoy, 5),
      '16:00:00',
      8,
      enUnidad,
    );

    const reportes = await app.get(ConsumoRepository).obtenerReportes(tarde.id);
    expect(
      Object.fromEntries(reportes.map((r) => [r.valor, r.unidad_terminada])),
    ).toEqual({ 3: false, 4: false, 7: false, 8: true });
  });
});
