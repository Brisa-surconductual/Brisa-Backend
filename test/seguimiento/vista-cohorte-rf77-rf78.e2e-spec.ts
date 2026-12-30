import { DiarioModule } from '../../src/modules/diario/diario.module';
import { ProcesarMetricasDiarioUseCase } from '../../src/modules/diario/application/use-cases/procesar-metricas-diario.use-case';
import { ProcesarRecalculoUseCase } from '../../src/modules/seguimiento/application/use-cases/procesar-recalculo.use-case';
import type { INestApplication } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../../prisma/prisma.service';
import { AdministrativoModule } from '../../src/modules/administrativo/administrativo.module';
import { SeguimientoIndividualPort } from '../../src/modules/administrativo/application/ports/seguimiento-individual.port';
import { SesionesProgramadasPort } from '../../src/modules/seguimiento/application/ports/fuentes-adherencia.port';
import { VistaCohortePort } from '../../src/modules/seguimiento/application/ports/vista-cohorte.port';
import { ProcesoDiarioCron } from '../../src/modules/seguimiento/infrastructure/cron/proceso-diario.cron';
import {
  diaColombia,
  moverDia,
} from '../../src/modules/seguimiento/domain/consumo/frecuencia-consumo.calculador';
import { crearActorConSesion } from '../administrativo/fixtures/actor-con-sesion';
import { instalarFiltroGlobalDeBrisa } from '../support/excepciones-http';

const urlPruebas = process.env.RF78_TEST_DATABASE_URL;
const conPostgres = urlPruebas ? describe : describe.skip;

conPostgres('RF-77 y RF-78 con los proveedores reales', () => {
  jest.setTimeout(60_000);
  let propietario: PrismaService;
  let backend: PrismaService;
  let app: INestApplication;
  let admin: Awaited<ReturnType<typeof crearActorConSesion>>;
  let grupal: typeof admin;
  let personalizada: typeof admin;
  let pendiente: typeof admin;
  let codigoGrupal: string;
  let codigoPersonalizada: string;
  const cohorte = randomUUID();
  const cronograma = randomUUID();
  const unidades = Array.from({ length: 3 }, () => randomUUID());
  const alerta = randomUUID();
  const inicio = moverDia(diaColombia(new Date()), -17);
  const ruta = `/admin/cohortes/${cohorte}`;

  function consultar(path: string) {
    const servidor = app.getHttpServer() as Parameters<typeof request>[0];
    return request(servidor).get(path).set('Cookie', admin.cookie);
  }

  beforeAll(async () => {
    const url = new URL(urlPruebas ?? '');
    if (
      url.hostname !== '127.0.0.1' ||
      !/^\/brisa_rf78_[a-z0-9_]+$/u.test(url.pathname)
    ) {
      throw new Error(
        'RF-78 requiere una base temporal brisa_rf78_* de localhost.',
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
    await propietario.$executeRaw`SELECT 1`;
    await backend.$executeRaw`SELECT 1`;
    const modulo = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot({ global: true }),
        AdministrativoModule,
        DiarioModule,
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(backend)
      // RF-75 recupera al arrancar el día sin procesar y publicaría una
      // fotografía que estas pruebas no esperan.
      .overrideProvider(ProcesoDiarioCron)
      .useValue({})
      // Adherencia consulta a Chat, que este montaje no incluye.
      .overrideProvider(SesionesProgramadasPort)
      .useValue({
        obtener: () =>
          Promise.resolve({
            unidades: unidades.map((id_unidad_temporal, i) => ({
              id_unidad_temporal,
              inicio: moverDia(inicio, 7 * i),
              fin: moverDia(inicio, 7 * i + 6),
              // RF-75: la unidad inicia y termina por instante; fin exclusivo.
              inicio_instante: new Date(
                `${moverDia(inicio, 7 * i)}T00:00:00-05:00`,
              ),
              fin_instante: new Date(
                `${moverDia(inicio, 7 * (i + 1))}T00:00:00-05:00`,
              ),
              publicada: false,
            })),
            cierresChat: [],
          }),
      })
      .compile();
    app = modulo.createNestApplication({ logger: false });
    app.use(cookieParser());
    instalarFiltroGlobalDeBrisa(app);
    await app.init();
    admin = await crearActorConSesion(
      app,
      propietario,
      'ADMINISTRATIVO',
      'RF-78',
    );
    grupal = await crearActorConSesion(app, propietario, 'ESTUDIANTE', 'RF-78');
    personalizada = await crearActorConSesion(
      app,
      propietario,
      'ESTUDIANTE',
      'RF-78',
    );
    pendiente = await crearActorConSesion(
      app,
      propietario,
      'ESTUDIANTE',
      'RF-78',
    );
    await propietario.$executeRaw`
      INSERT INTO cronograma.cronogramas (id_cronograma, nombre_cronograma)
      VALUES (${cronograma}::uuid, ${'Cronograma RF-78 ' + cronograma})`;
    for (const [i, unidad] of unidades.entries()) {
      await propietario.$executeRaw`
        INSERT INTO cronograma.unidades_temporales
          (id_unidad_temporal, id_cronograma, nombre_unidad, orden_unidad, fecha_inicio, fecha_fin)
        VALUES (${unidad}::uuid, ${cronograma}::uuid, ${'Unidad ' + (i + 1)}, ${i + 1},
          ${moverDia(inicio, 7 * i)}::date, ${moverDia(inicio, 7 * i + 6)}::date)`;
    }
    await propietario.$executeRaw`
      UPDATE cronograma.cronogramas SET estado = 'ACTIVO', fecha_activacion = now()
      WHERE id_cronograma = ${cronograma}::uuid`;
    await propietario.$executeRaw`
      INSERT INTO administrativo.cohortes
        (id_cohorte, nombre_cohorte, fecha_inicio_programa, fecha_fin_programa, id_cronograma, estado, creado_por)
      VALUES (${cohorte}::uuid, ${'Cohorte RF-78 ' + cohorte}, ${inicio}::date, ${moverDia(inicio, 20)}::date,
        ${cronograma}::uuid, 'ACTIVA', ${admin.id}::uuid)`;
    for (const alumno of [grupal, personalizada]) {
      await propietario.$executeRaw`
        INSERT INTO usuario.linea_base (id_usuario, entidad_educativa, programa_academico,
          semestre_cursado, nivel_academico, ciudad, fecha_inicio_consumo, motivo_inicio_consumo,
          fecha_ultimo_consumo, frecuencia_consumo)
        VALUES (${alumno.id}::uuid, 'Institución de prueba', 'Programa de prueba', 2, 'PREGRADO', 'Neiva',
          ${moverDia(inicio, -365)}::date, 'CURIOSIDAD', ${inicio}::date, 4)`;
      await propietario.$executeRaw`
        INSERT INTO administrativo.cohorte_participantes (id_cohorte, id_usuario, estado, actualizado_por)
        VALUES (${cohorte}::uuid, ${alumno.id}::uuid, 'ACTIVO', ${admin.id}::uuid)`;
    }
    await propietario.$executeRaw`
      INSERT INTO administrativo.cohorte_participantes (id_cohorte, id_usuario, estado, actualizado_por)
      VALUES (${cohorte}::uuid, ${pendiente.id}::uuid, 'PENDIENTE_VALIDACION', ${admin.id}::uuid)`;
    await propietario.$executeRaw`
      INSERT INTO chat.tipo_terapia (id_usuario, modalidad)
      VALUES (${personalizada.id}::uuid, 'PERSONALIZADA')`;

    const codigos = await propietario.$queryRaw<
      { id_usuario: string; codigo_participante: string }[]
    >`
      SELECT id_usuario, codigo_participante FROM administrativo.seudonimos_participante
      WHERE id_usuario = ANY(${[grupal.id, personalizada.id]}::uuid[])`;
    const porId = new Map(
      codigos.map((f) => [f.id_usuario, f.codigo_participante]),
    );
    codigoGrupal = porId.get(grupal.id)!;
    codigoPersonalizada = porId.get(personalizada.id)!;
    await sembrarIndicadores();
    // La comprobación HTTP tiene un plazo acotado y usa una segunda conexión
    // durante la auditoría. Acondicionamos ambas conexiones del entorno local.
    await Promise.all([
      backend.$executeRaw`SELECT 1`,
      backend.$executeRaw`SELECT 1`,
    ]);
  });

  afterAll(async () => {
    await app?.close();
    await backend?.$disconnect();
    await propietario?.$disconnect();
  });

  async function sembrarAdherencia(id: string, valor: number) {
    await propietario.$executeRaw`
      INSERT INTO seguimiento.adherencia_global (id_usuario, id_unidad_temporal, indice,
        componente_chat, causa_diario, causa_gamificacion, causa_notificaciones,
        pesos_efectivos, tipo_valor, version_regla, parametros_usados, referencia_datos_fuente, timestamp_calculo)
      VALUES (${id}::uuid, ${unidades[0]}::uuid, ${valor}, ${valor}, 'FUENTE_NO_DISPONIBLE',
        'FUENTE_NO_DISPONIBLE', 'FUENTE_NO_DISPONIBLE', '{"chat":1}', 'DEFINITIVO', 'RF-67_v2.1', '{}', '{}', now())`;
  }

  async function sembrarIndicadores() {
    await sembrarAdherencia(grupal.id, 60);
    await sembrarAdherencia(personalizada.id, 76.8);
    await sembrarAdherencia(pendiente.id, 100);
    await propietario.$executeRaw`
      INSERT INTO seguimiento.puntajes_progreso (id_usuario, id_unidad_temporal, puntaje,
        pesos_utilizados, tabla_puntaje_utilizada, version_regla, parametros_usados, referencia_datos_fuente, timestamp_calculo)
      VALUES (${grupal.id}::uuid, ${unidades[0]}::uuid, 80, '{}', '{}', 'RF-69_v2.0', '{}', '{}', now())`;
    await propietario.$executeRaw`
      INSERT INTO seguimiento.niveles_progreso (id_usuario, id_unidad_temporal, nivel, puntaje,
        rangos_aplicados, version_regla, parametros_usados, referencia_datos_fuente, timestamp_calculo)
      VALUES (${grupal.id}::uuid, ${unidades[0]}::uuid, 'CONSOLIDADO', 80, '[]', 'RF-70_v1.2', '{}', '{}', now())`;
    await propietario.$executeRaw`
      INSERT INTO seguimiento.cierres_unidad (id_usuario, id_unidad_temporal, orden_unidad)
      VALUES (${grupal.id}::uuid, ${unidades[0]}::uuid, 1)`;
    await propietario.$executeRaw`
      INSERT INTO seguimiento.craving_unidad (id_usuario, id_unidad_temporal, promedio, tendencia, causa_tendencia,
        n_chat, total_registros, version_regla, parametros_usados, referencia_datos_fuente, timestamp_calculo)
      VALUES (${grupal.id}::uuid, ${unidades[0]}::uuid, 3.1, 'NO_CALCULADA', 'PERIODO_SIN_REFERENCIA',
        1, 1, 'RF-62_v1.1', '{}', '{}', now())`;
    await propietario.$executeRaw`
      INSERT INTO seguimiento.episodios_craving (id_alerta, id_usuario, origen, id_registro_origen,
        nivel, umbral, fecha_episodio, id_unidad_temporal, estado_unidad, version_regla, parametros_usados, referencia_datos_fuente)
      VALUES (${alerta}::uuid, ${grupal.id}::uuid, 'SOS', ${randomUUID()}::uuid, 4, 3, now(),
        ${unidades[0]}::uuid, 'ASIGNADA', 'RF-63_v2.1', '{}', '{}')`;
    await propietario.$executeRaw`
      INSERT INTO seguimiento.inactividad (id_usuario, estado_senal, dias_inactivo, fecha_ultima_interaccion,
        fecha_ultima_evaluacion, fecha_resolucion, umbral_usado, id_unidad_temporal, estado_unidad,
        version_regla, parametros_usados, referencia_datos_fuente)
      VALUES (${grupal.id}::uuid, 'RESUELTA', 7, ${inicio}::date, ${moverDia(inicio, 6)}::date,
        now(), 7, ${unidades[0]}::uuid, 'ASIGNADA', 'RF-68_v2.1', '{}', '{}')`;
  }

  it('sirve solo la fotografía precalculada con modalidades, unidades vacías y respaldo M-08', async () => {
    const vista = app.get(VistaCohortePort);
    await expect(vista.obtener(cohorte, undefined, false)).resolves.toEqual([]);
    expect(
      (await consultar(ruta + '/vista-agregada').expect(200)).body,
    ).toMatchObject({ estado_agregacion: 'PENDIENTE', datos: null });
    expect(
      (await consultar(ruta + '/evolucion').expect(200)).body,
    ).toMatchObject({
      estado: 'PENDIENTE',
      datos: null,
      serie_unidades_temporales: [],
    });

    const publicados = await vista.actualizarProgramada();
    expect(publicados).toBeGreaterThan(0);
    await expect(vista.actualizarProgramada()).resolves.toBe(0);
    const general = await consultar(ruta + '/vista-agregada').expect(200);
    expect(general.body).toMatchObject({
      estado: 'DISPONIBLE',
      datos: {
        total_usuarios_activos: 2,
        tasa_adherencia_promedio: 68.4,
        distribucion_niveles_progreso: [
          { nivel: 'COMPLETADO', total_usuarios: 1 },
        ],
        alertas_craving_pendientes: 1,
        alertas_inactividad_pendientes: 0,
      },
    });
    expect(JSON.stringify(general.body)).not.toContain(grupal.id);
    expect(
      (await consultar('/admin/dashboard').expect(200)).body,
    ).toMatchObject({
      id_cohorte: cohorte,
      vista_conductual: { datos: { tasa_adherencia_promedio: 68.4 } },
      total_alertas_criticas_pendientes: 1,
    });
    expect(
      (
        await consultar(ruta + '/vista-agregada')
          .query({ modalidad_terapeutica: 'PERSONALIZADA' })
          .expect(200)
      ).body,
    ).toMatchObject({
      datos: { total_usuarios_activos: 1, tasa_adherencia_promedio: 76.8 },
    });
    expect(
      (await consultar(ruta + '/evolucion').expect(200)).body,
    ).toMatchObject({
      estado: 'ACTUALIZADO',
      datos: {
        id_ultima_unidad_transcurrida: unidades[1],
        indicadores: [
          {
            id_unidad_temporal: unidades[0],
            alertas_pendientes: { INACTIVIDAD: 0, CRAVING_ELEVADO: 1 },
            alertas_generadas: { INACTIVIDAD: 1, CRAVING_ELEVADO: 1 },
          },
          { id_unidad_temporal: unidades[1] },
        ],
      },
      serie_unidades_temporales: unidades.slice(0, 2),
      serie_adherencia_promedio: [68.4, null],
      serie_nivel_progreso_distribucion: [{ COMPLETADO: 1 }, {}],
      serie_craving_promedio: [3.1, null],
    });
    expect(
      (
        await consultar(ruta + '/evolucion')
          .query({ incluir_historicas: false, modalidad_terapeutica: 'GRUPAL' })
          .expect(200)
      ).body,
    ).toMatchObject({
      serie_unidades_temporales: [unidades[1]],
      serie_adherencia_promedio: [null],
    });

    const falla = jest.spyOn(vista, 'obtener');
    try {
      falla.mockRejectedValueOnce(new Error('Caída controlada'));
      expect(
        (await consultar(ruta + '/vista-agregada').expect(503)).body,
      ).toMatchObject({
        estado: 'DESACTUALIZADA',
        datos: { tasa_adherencia_promedio: 68.4 },
      });
      falla.mockRejectedValueOnce(new Error('Caída controlada'));
      expect(
        (await consultar(ruta + '/evolucion').expect(503)).body,
      ).toMatchObject({
        estado: 'NO_DISPONIBLE',
        codigo: 'SEGUIMIENTO_NO_DISPONIBLE',
      });
    } finally {
      falla.mockRestore();
    }
  });

  it('ejecuta las seis operaciones de RF-77 por seudónimo, con una consulta por lote', async () => {
    const individual = app.get(SeguimientoIndividualPort);
    await expect(
      individual.obtenerPerfilSeguimiento(codigoGrupal),
    ).resolves.toMatchObject({
      codigo_participante: codigoGrupal,
      indicadores_adherencia: { tasa_adherencia: 0.6 },
      indicadores_progreso: {
        nivel_progreso: 'COMPLETADO',
        unidades_completadas: 1,
      },
      alertas_activas: [{ id_alerta: alerta, tipo_alerta: 'CRAVING_ELEVADO' }],
    });
    await expect(
      individual.obtenerAlertasParticipante(codigoGrupal, 2, 20),
    ).resolves.toMatchObject({ total: 2, items: [] });
    await expect(individual.buscarAlerta(alerta)).resolves.toMatchObject({
      codigo_participante: codigoGrupal,
      alerta: { id_alerta: alerta, fuente_alerta: 'RF-63' },
    });
    await expect(
      individual.obtenerHistorialCuantitativo(codigoGrupal),
    ).resolves.toMatchObject({
      unidades: [
        {
          tasa_adherencia: 0.6,
          nivel_progreso: 'COMPLETADO',
          fecha_inicio_unidad: inicio,
        },
      ],
    });
    const raw = jest.spyOn(backend, '$queryRaw');
    const codigos = [
      codigoGrupal,
      codigoPersonalizada,
      codigoGrupal,
      'P-DESCONOCIDO',
    ];
    try {
      const indicadores = await individual.obtenerIndicadoresLote(codigos);
      expect(indicadores).toHaveLength(2);
      expect(
        indicadores.find(
          ({ codigo_participante }) =>
            codigo_participante === codigoPersonalizada,
        )?.tasa_adherencia,
      ).toBeCloseTo(0.768);
      expect(raw).toHaveBeenCalledTimes(1);
      raw.mockClear();
      await expect(
        individual.obtenerAlertasActivasLote(codigos),
      ).resolves.toMatchObject([
        { codigo_participante: codigoGrupal, id_alerta: alerta },
      ]);
      expect(raw).toHaveBeenCalledTimes(1);
    } finally {
      raw.mockRestore();
    }
    await expect(
      individual.obtenerPerfilSeguimiento('P-DESCONOCIDO'),
    ).resolves.toBeNull();
    await expect(
      individual.obtenerHistorialCuantitativo('P-DESCONOCIDO'),
    ).resolves.toBeNull();
    const sinDatos = await crearActorConSesion(
      app,
      propietario,
      'ESTUDIANTE',
      'RF-77 vacío',
    );
    const [{ codigo }] = await propietario.$queryRaw<{ codigo: string }[]>`
      SELECT administrativo.fn_obtener_codigo_participante(${sinDatos.id}::uuid) AS codigo`;
    await expect(
      individual.obtenerPerfilSeguimiento(codigo),
    ).resolves.toBeNull();
    await expect(individual.obtenerIndicadoresLote([codigo])).resolves.toEqual(
      [],
    );
    await expect(
      individual.obtenerAlertasActivasLote([codigo]),
    ).resolves.toEqual([]);
  });

  /** Segunda cohorte activa con su propio cronograma y una fotografía previa. */
  async function crearOtraCohorte() {
    const id = randomUUID();
    const otroCronograma = randomUUID();
    await propietario.$executeRaw`
      INSERT INTO cronograma.cronogramas (id_cronograma, nombre_cronograma)
      VALUES (${otroCronograma}::uuid, ${'Cronograma RF-78 ' + otroCronograma})`;
    await propietario.$executeRaw`
      INSERT INTO cronograma.unidades_temporales
        (id_unidad_temporal, id_cronograma, nombre_unidad, orden_unidad, fecha_inicio, fecha_fin)
      VALUES (${randomUUID()}::uuid, ${otroCronograma}::uuid, 'Unidad 1', 1, ${inicio}::date, ${moverDia(inicio, 6)}::date)`;
    await propietario.$executeRaw`
      UPDATE cronograma.cronogramas SET estado = 'ACTIVO', fecha_activacion = now()
      WHERE id_cronograma = ${otroCronograma}::uuid`;
    await propietario.$executeRaw`
      INSERT INTO administrativo.cohortes
        (id_cohorte, nombre_cohorte, fecha_inicio_programa, fecha_fin_programa, id_cronograma, estado, creado_por)
      VALUES (${id}::uuid, ${'Cohorte RF-78 ' + id}, ${inicio}::date, ${moverDia(inicio, 20)}::date,
        ${otroCronograma}::uuid, 'ACTIVA', ${admin.id}::uuid)`;
    await propietario.$executeRaw`SELECT seguimiento.fn_actualizar_vista_cohorte(${id}::uuid)`;
    const otraCohorte = async () => {
      const [fila] = await propietario.$queryRaw<{ fecha: Date }[]>`
        SELECT max(timestamp_calculo) AS fecha FROM seguimiento.vista_cohorte WHERE id_cohorte = ${id}::uuid`;
      return fila.fecha;
    };
    const inicial = await otraCohorte();
    return { otraCohorte, fechaOtra: () => Promise.resolve(inicial) };
  }

  it('atender una alerta y un evento del estudiante refrescan al momento solo su cohorte', async () => {
    const { otraCohorte, fechaOtra } = await crearOtraCohorte();
    const foto = async () => {
      const [fila] = await propietario.$queryRaw<
        { pendientes: number; fecha: Date }[]
      >`
        SELECT (alertas_pendientes->>'CRAVING_ELEVADO')::int AS pendientes, timestamp_calculo AS fecha
        FROM seguimiento.vista_cohorte
        WHERE id_cohorte = ${cohorte}::uuid AND id_unidad_temporal IS NULL AND modalidad IS NULL`;
      return fila;
    };
    const antes = await foto();
    expect(antes.pendientes).toBe(1);

    const servidor = app.getHttpServer() as Parameters<typeof request>[0];
    await request(servidor)
      .post(`/admin/alertas/${alerta}/atender`)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .send({ motivo: 'Se contactó al participante.' })
      .expect(200);

    const atendida = await foto();
    expect(atendida.pendientes).toBe(0);
    expect(atendida.fecha.getTime()).toBeGreaterThan(antes.fecha.getTime());

    // Un SOS del estudiante recorre la cola, la tabla y el motor.
    await backend.$executeRaw`
      SELECT seguimiento.fn_encolar_recalculo(${grupal.id}::uuid, 'SOS_ACTIVADO', NULL, interval '0')`;
    await propietario.$executeRaw`
      UPDATE seguimiento.cola_recalculo SET disponible_desde = now() WHERE id_usuario = ${grupal.id}::uuid`;
    await expect(
      app.get(ProcesarRecalculoUseCase).procesarSiguiente(),
    ).resolves.toBe(true);
    expect((await foto()).fecha.getTime()).toBeGreaterThan(
      atendida.fecha.getTime(),
    );

    // Nada de lo anterior tocó la fotografía de la otra cohorte.
    await expect(fechaOtra()).resolves.toEqual(await otraCohorte());

    const vista = app.get(VistaCohortePort);
    // Quien no participa activamente en una cohorte no refresca nada.
    await expect(vista.actualizarPorUsuario(pendiente.id)).resolves.toBe(0);
    await expect(
      Promise.all([
        vista.actualizarPorUsuario(grupal.id),
        vista.actualizarPorUsuario(personalizada.id),
      ]),
    ).resolves.toHaveLength(2);
  });

  it('RF-77: un indicador en error sin valores previos se expone con su estado', async () => {
    const nuevo = await crearActorConSesion(
      app,
      propietario,
      'ESTUDIANTE',
      'RF-78',
    );
    await propietario.$executeRaw`
      INSERT INTO administrativo.cohorte_participantes (id_cohorte, id_usuario, estado, actualizado_por)
      VALUES (${cohorte}::uuid, ${nuevo.id}::uuid, 'PENDIENTE_VALIDACION', ${admin.id}::uuid)`;
    const [{ codigo_participante: codigo }] = await propietario.$queryRaw<
      { codigo_participante: string }[]
    >`SELECT codigo_participante FROM administrativo.seudonimos_participante WHERE id_usuario = ${nuevo.id}::uuid`;
    await backend.$executeRaw`
      SELECT seguimiento.fn_marcar_indicadores(${nuevo.id}::uuid,
        ARRAY['ADHERENCIA_GLOBAL']::seguimiento.indicador_enum[], 'ERROR_CALCULO', 'FALLO_CALCULO')`;
    const individual = app.get(SeguimientoIndividualPort);
    const estados = {
      tasa_adherencia: {
        estado: 'ERROR_CALCULO',
        fecha_ultimo_calculo: null,
      },
      dias_con_registro: null,
      tendencia_consumo: null,
      nivel_progreso: null,
    };

    await expect(
      individual.obtenerPerfilSeguimiento(codigo),
    ).resolves.toMatchObject({
      indicadores_adherencia: { tasa_adherencia: null },
      estados_indicadores: estados,
    });
    await expect(
      individual.obtenerIndicadoresLote([codigo]),
    ).resolves.toMatchObject([{ estados_indicadores: estados }]);
  });

  it('recorrido: escribir en el diario cambia ficha y cohorte, y sin datos nuevos los valores se repiten (RF-80)', async () => {
    const motor = app.get(ProcesarRecalculoUseCase);
    const individual = app.get(SeguimientoIndividualPort);
    const procesar = async () => {
      // Se vacía toda la cola: con trabajos pendientes de otro estudiante de la cohorte, la
      // fotografía reciente no se refresca y la comparación dependería del tiempo transcurrido.
      await propietario.$executeRaw`
        UPDATE seguimiento.cola_recalculo SET disponible_desde = now()`;
      while (await motor.procesarSiguiente());
    };
    const valores = async () => {
      const ficha = await individual.obtenerPerfilSeguimiento(codigoGrupal);
      const cohortes = await propietario.$queryRaw<Record<string, unknown>[]>`
        SELECT to_jsonb(v) - 'id_vista' - 'timestamp_calculo' - 'referencia_datos_fuente' - 'fecha_actualizacion' AS fila
        FROM seguimiento.vista_cohorte v WHERE id_cohorte = ${cohorte}::uuid
        ORDER BY id_unidad_temporal NULLS FIRST, modalidad NULLS FIRST`;
      return {
        adherencia: ficha?.indicadores_adherencia,
        progreso: ficha?.indicadores_progreso,
        tendencia: ficha?.tendencia_consumo,
        cohortes,
      };
    };
    const fotografia = async () => {
      const [fila] = await propietario.$queryRaw<{ fecha: Date }[]>`
        SELECT max(timestamp_calculo) AS fecha FROM seguimiento.vista_cohorte
        WHERE id_cohorte = ${cohorte}::uuid`;
      return fila.fecha.getTime();
    };
    // El diario exige un consentimiento vigente.
    const consentimiento = randomUUID();
    await propietario.$executeRaw`
      INSERT INTO usuario.consentimientos (id_consentimiento, version_consentimiento, url_contenido, titulo)
      VALUES (${consentimiento}::uuid, ${consentimiento.slice(0, 18)}, 'https://example.invalid/consentimiento', 'Consentimiento del recorrido')`;
    await propietario.$executeRaw`
      UPDATE usuario.usuarios SET id_consentimiento = ${consentimiento}::uuid WHERE id_usuario = ${grupal.id}::uuid`;
    await procesar();
    const antes = await valores();
    const fechaAntes = await fotografia();

    const [entrada] = await backend.$queryRaw<{ id_entrada: string }[]>`
      SELECT id_entrada::text FROM diario.registrar_entrada(${grupal.id}::uuid, 'Entrada del recorrido',
        'NEUTRO'::varchar, 2::smallint, false, NULL::uuid, NULL::integer)`;
    // En producción lo ejecuta el worker de métricas del diario.
    const [evento] = await propietario.$queryRaw<{ id: string }[]>`
      SELECT id_evento::text AS id FROM diario.eventos_entrada WHERE id_entrada = ${entrada.id_entrada}::uuid`;
    await app
      .get(ProcesarMetricasDiarioUseCase)
      .execute(grupal.id, [evento.id], 6);
    await procesar();

    const despues = await valores();
    expect(despues.adherencia?.dias_con_registro ?? 0).toBeGreaterThan(
      antes.adherencia?.dias_con_registro ?? 0,
    );
    expect(await fotografia()).toBeGreaterThan(fechaAntes);

    await backend.$executeRaw`
      SELECT seguimiento.fn_encolar_recalculo(${grupal.id}::uuid, 'RECALCULO_PROGRAMADO', NULL, interval '0')`;
    await procesar();
    await expect(valores()).resolves.toEqual(despues);
  });

  it('en una ráfaga de la misma cohorte solo refresca el último trabajo', async () => {
    const vista = app.get(VistaCohortePort);
    await propietario.$executeRaw`DELETE FROM seguimiento.cola_recalculo`;
    await expect(
      vista.actualizarPorUsuario(grupal.id),
    ).resolves.toBeGreaterThan(0);
    await backend.$executeRaw`
      SELECT seguimiento.fn_encolar_recalculo(${personalizada.id}::uuid, 'SOS_ACTIVADO', NULL, interval '0')`;

    await expect(vista.actualizarPorUsuario(grupal.id)).resolves.toBe(0);
    // Con la fotografía vieja se refresca aunque queden trabajos en espera.
    await propietario.$executeRaw`
      UPDATE seguimiento.vista_cohorte SET timestamp_calculo = now() - interval '6 seconds'
      WHERE id_cohorte = ${cohorte}::uuid`;
    await expect(
      vista.actualizarPorUsuario(grupal.id),
    ).resolves.toBeGreaterThan(0);
    // El último de la ráfaga siempre refresca.
    await expect(
      vista.actualizarPorUsuario(personalizada.id),
    ).resolves.toBeGreaterThan(0);
  });
});
