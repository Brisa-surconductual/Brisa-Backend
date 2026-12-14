import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { SesionesProgramadasPort } from '../../src/modules/seguimiento/application/ports/fuentes-adherencia.port';
import { ProcesarRecalculoUseCase } from '../../src/modules/seguimiento/application/use-cases/procesar-recalculo.use-case';
import {
  diaColombia,
  moverDia,
} from '../../src/modules/seguimiento/domain/consumo/frecuencia-consumo.calculador';
import { RecalculoCron } from '../../src/modules/seguimiento/infrastructure/cron/recalculo.cron';
import { SeguimientoModule } from '../../src/modules/seguimiento/seguimiento.module';

const urlPruebas = process.env.RF60_TEST_DATABASE_URL;
const conPostgres = urlPruebas ? describe : describe.skip;
const hoy = diaColombia(new Date());
const fecha = (dia: string, hora = '12:00:00') =>
  new Date(`${dia}T${hora}-05:00`);

conPostgres('RF-60, RF-61, RF-62 y RF-64 con PostgreSQL', () => {
  let prisma: PrismaService;
  let backend: PrismaService;
  let modulo: TestingModule;
  let consentimiento: string;
  const asignada = randomUUID();
  const anterior = randomUUID();
  const actual = randomUUID();
  const futura = randomUUID();
  const estudiante = randomUUID();

  beforeAll(async () => {
    const url = new URL(urlPruebas!);
    if (
      url.hostname !== '127.0.0.1' ||
      !/^\/brisa_rf60_[a-z0-9_]+$/u.test(url.pathname)
    ) {
      throw new Error(
        'La integración de indicadores clínicos requiere PostgreSQL local desechable.',
      );
    }
    const previa = process.env.DATABASE_URL;
    try {
      process.env.DATABASE_URL = url.toString();
      prisma = new PrismaService();
      url.username = 'brisa_app';
      process.env.DATABASE_URL = url.toString();
      backend = new PrismaService();
    } finally {
      if (previa === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previa;
    }
    await backend.$connect();
    modulo = await Test.createTestingModule({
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
    const [documento] = await prisma.$queryRaw<{ id_consentimiento: string }[]>`
      INSERT INTO usuario.consentimientos (version_consentimiento, url_contenido, titulo)
      VALUES (${randomUUID().slice(0, 8)}, 'https://example.test/rf60', 'Consentimiento de prueba')
      RETURNING id_consentimiento`;
    consentimiento = documento.id_consentimiento;
    await crearEstudiante(estudiante);
    await prepararCronograma();
  }, 45_000);

  afterAll(async () => {
    await modulo?.close();
    await backend?.$disconnect();
    await prisma?.$disconnect();
  });

  async function crearEstudiante(id: string) {
    await prisma.$executeRaw`
      INSERT INTO usuario.usuarios (id_usuario, correo_electronico, contrasena_hash, estado_registro,
        consentimiento_aceptado, registro_consumo_aceptado, id_consentimiento, fecha_registro)
      VALUES (${id}::uuid, ${`${id}@example.test`}, ${randomUUID()}, 'REGISTRO_COMPLETO',
        true, true, ${consentimiento}::uuid, now())`;
  }

  async function prepararCronograma() {
    const inicio = moverDia(hoy, -8);
    await prisma.$transaction([
      prisma.$executeRaw`
        INSERT INTO cronograma.cronogramas (id_cronograma, nombre_cronograma, estado, fecha_activacion)
        VALUES (${asignada}::uuid, 'RF-60 local', 'ACTIVO', ${fecha(inicio, '00:00:00')})`,
      prisma.$executeRaw`
        INSERT INTO cronograma.unidades_temporales (id_unidad_temporal, id_cronograma, nombre_unidad, orden_unidad, fecha_inicio, fecha_fin)
        VALUES (${anterior}::uuid, ${asignada}::uuid, 'Semana 1', 1, ${inicio}::date, ${moverDia(hoy, -4)}::date),
          (${actual}::uuid, ${asignada}::uuid, 'Semana 2', 2, ${moverDia(hoy, -3)}::date, ${moverDia(hoy, 2)}::date),
          (${futura}::uuid, ${asignada}::uuid, 'Semana 3', 3, ${moverDia(hoy, 3)}::date, ${moverDia(hoy, 9)}::date)`,
      prisma.$executeRaw`
        INSERT INTO cronograma.cronogramas_usuario (id_usuario, id_cronograma, fecha_inicio_usuario)
        VALUES (${estudiante}::uuid, ${asignada}::uuid, ${fecha(inicio, '00:00:00')})`,
    ]);
  }

  async function escribir(
    id: string,
    codigo: string,
    nivel: number | null,
    captura: Date,
  ) {
    return prisma.$transaction(async (tx) => {
      // El fixture usa el registro real de M-02 y simula la entrega histórica a M-05.
      const [origen] = await tx.$queryRaw<{ id_entrada: string }[]>`
        SELECT id_entrada FROM diario.registrar_entrada(${id}::uuid, 'Entrada sintética',
          ${codigo}::varchar, ${nivel}::smallint, ${nivel === null})`;
      await tx.$queryRaw`
        SELECT seguimiento.fn_consolidar_entrada_diario(id_entrada, id_usuario, codigo_estado,
          version_catalogo_estado, nivel_deseo_consumo, deseo_no_seguro, ${captura})
        FROM diario.entradas WHERE id_entrada = ${origen.id_entrada}::uuid`;
      return origen.id_entrada;
    });
  }

  async function responderChat(captura: Date) {
    const sesion = randomUUID();
    const flujo = randomUUID();
    const nodo = randomUUID();
    const interaccion = randomUUID();
    await prisma.$transaction([
      prisma.$executeRaw`INSERT INTO chat.tipo_nodo (nombre) VALUES ('PREGUNTA') ON CONFLICT (nombre) DO NOTHING`,
      prisma.$executeRaw`
        INSERT INTO chat.flujo_conversacion (id_flujo, nombre, modalidad, version, creado_por)
        VALUES (${flujo}::uuid, 'RF-60 local', 'GRUPAL', 1, ${estudiante}::uuid)`,
      prisma.$executeRaw`
        INSERT INTO chat.nodos (id_nodo, id_flujo, id_tipo_nodo, contenido, creado_por)
        SELECT ${nodo}::uuid, ${flujo}::uuid, id_tipo_nodo, '{"texto":"Prueba"}', ${estudiante}::uuid
        FROM chat.tipo_nodo WHERE nombre = 'PREGUNTA'`,
      prisma.$executeRaw`
        INSERT INTO chat.sesiones (id_sesion, id_usuario, id_flujo_conversacional, version_arbol_utilizada,
          modalidad_activa, id_nodo_actual, fecha_inicio, fecha_ultima_interaccion)
        VALUES (${sesion}::uuid, ${estudiante}::uuid, ${flujo}::uuid, 1, 'GRUPAL', ${nodo}::uuid, ${captura}, ${captura})`,
      prisma.$executeRaw`
        INSERT INTO chat.interacciones (id_interaccion, id_sesion, id_nodo, secuencia, timestamp_interaccion, fecha_creacion)
        VALUES (${interaccion}::uuid, ${sesion}::uuid, ${nodo}::uuid, 1, ${captura}, ${captura})`,
      prisma.$executeRaw`
        INSERT INTO seguimiento.sesiones_chat (id_sesion, id_usuario, tipo_sesion, estado_cierre, origen,
          modalidad, fecha_inicio, fecha_fin, id_unidad_temporal, estado_unidad, total_variables)
        VALUES (${sesion}::uuid, ${estudiante}::uuid, 'REGULAR', 'COMPLETADA', 'CIERRE_SESION',
          'GRUPAL', ${captura}, ${captura}, ${actual}::uuid, 'ASIGNADA', 1)`,
      prisma.$executeRaw`
        INSERT INTO seguimiento.variables_sesion (id_interaccion, id_sesion, id_usuario, codigo_variable, valor,
          timestamp_interaccion, fecha_creacion_origen, fecha_dia_local, estado_etiquetado, id_unidad_temporal, estado_unidad)
        VALUES (${interaccion}::uuid, ${sesion}::uuid, ${estudiante}::uuid, 'NIVEL_CRAVING', '8'::jsonb,
          ${captura}, ${captura}, ${diaColombia(captura)}::date, 'PENDIENTE_PERFIL', ${actual}::uuid, 'ASIGNADA')`,
    ]);
    return sesion;
  }

  it('integra cronograma, diario, chat, cron, estados y una sola auditoría por el motor', async () => {
    const ultimoDiaAnterior = moverDia(hoy, -4);
    const primeroActual = moverDia(hoy, -3);
    const entrada = await escribir(
      estudiante,
      'NEUTRO',
      2,
      fecha(ultimoDiaAnterior, '23:30:00'),
    );
    await escribir(
      estudiante,
      'NEUTRO',
      2,
      fecha(ultimoDiaAnterior, '23:45:00'),
    );
    await escribir(estudiante, 'NEUTRO', 3, fecha(primeroActual, '00:10:00'));
    await escribir(
      estudiante,
      'NO_SEGURO',
      null,
      fecha(primeroActual, '05:59:00'),
    );
    await escribir(
      estudiante,
      'NO_SEGURO',
      4,
      fecha(primeroActual, '06:00:00'),
    );
    const sesion = await responderChat(fecha(primeroActual, '12:00:00'));
    await prisma.$queryRaw`SELECT r_id_trabajo FROM seguimiento.fn_encolar_recalculo(${estudiante}::uuid, 'NUEVA_ENTRADA_DIARIO', ${entrada}::uuid, interval '0')`;
    await prisma.$queryRaw`SELECT r_id_trabajo FROM seguimiento.fn_encolar_recalculo(${estudiante}::uuid, 'NUEVA_SESION_CHAT', ${sesion}::uuid, interval '0')`;
    await prisma.$executeRaw`
      UPDATE seguimiento.cola_recalculo SET disponible_desde = now() WHERE id_usuario = ${estudiante}::uuid`;
    await modulo.get(RecalculoCron).ejecutar();

    const [p] = await prisma.$queryRaw<object[]>`
      SELECT patron_hora_pico::text[], promedio_craving_hora_pico::float8, total_entradas_validas,
        total_entradas_excluidas, version_regla, parametros_usados
      FROM seguimiento.patrones_craving WHERE id_usuario = ${estudiante}::uuid`;
    expect(p).toEqual({
      patron_hora_pico: ['TARDE'],
      promedio_craving_hora_pico: 4.2,
      total_entradas_validas: 5,
      total_entradas_excluidas: 1,
      version_regla: 'RF-60_v1.1',
      parametros_usados: { MINIMO_ENTRADAS_ANALISIS: 5 },
    });
    const [emocion] = await prisma.$queryRaw<object[]>`
      SELECT periodo_agrupacion::text, distribucion, estado_predominante, causa_predominante::text
      FROM seguimiento.distribuciones_emocionales WHERE id_usuario = ${estudiante}::uuid AND periodo_referencia = ${actual}`;
    expect(emocion).toEqual({
      periodo_agrupacion: 'POR_UNIDAD_CRONOGRAMA',
      distribucion: [
        { categoria: 'NEUTRO', n_entradas: 1, porcentaje: 33.3 },
        { categoria: 'NO_SEGURO', n_entradas: 2, porcentaje: 66.7 },
      ],
      estado_predominante: ['NEUTRO'],
      causa_predominante: null,
    });
    const unidades = await prisma.$queryRaw<object[]>`
      SELECT id_unidad_temporal, promedio::float8, n_diario, n_chat, total_entradas_excluidas,
        tendencia::text, causa_tendencia::text, variacion_porcentual::float8
      FROM seguimiento.craving_unidad WHERE id_usuario = ${estudiante}::uuid ORDER BY promedio`;
    expect(unidades).toEqual([
      {
        id_unidad_temporal: anterior,
        promedio: 2,
        n_diario: 2,
        n_chat: 0,
        total_entradas_excluidas: 0,
        tendencia: 'NO_CALCULADA',
        causa_tendencia: 'PERIODO_SIN_REFERENCIA',
        variacion_porcentual: null,
      },
      {
        id_unidad_temporal: actual,
        promedio: 3.73,
        n_diario: 2,
        n_chat: 1,
        total_entradas_excluidas: 1,
        tendencia: 'INCREMENTO',
        causa_tendencia: null,
        variacion_porcentual: 86.5,
      },
    ]);
    const [asociacion] = await prisma.$queryRaw<object[]>`
      SELECT minimo_utilizado, causa::text, total_entradas_analizadas, total_entradas_excluidas
      FROM seguimiento.asociaciones_emocion_craving WHERE id_usuario = ${estudiante}::uuid`;
    expect(asociacion).toEqual({
      minimo_utilizado: 5,
      causa: 'DATOS_INSUFICIENTES',
      total_entradas_analizadas: 3,
      total_entradas_excluidas: 2,
    });
    const [estado] = await prisma.$queryRaw<object[]>`
      SELECT (SELECT count(*)::int FROM seguimiento.estado_indicadores WHERE id_usuario = ${estudiante}::uuid AND estado = 'ACTUALIZADO'
        AND indicador IN ('PATRONES_CRAVING', 'DISTRIBUCION_EMOCIONAL', 'CRAVING_UNIDAD', 'ASOCIACION_EMOCION_CRAVING')) AS indicadores,
        (SELECT count(*)::int FROM seguimiento.bitacora_recalculo WHERE id_usuario = ${estudiante}::uuid AND estado = 'EXITOSO') AS auditorias,
        (SELECT estado::text FROM seguimiento.cola_recalculo WHERE id_usuario = ${estudiante}::uuid) AS cola_general`;
    expect(estado).toEqual({
      indicadores: 4,
      auditorias: 1,
      cola_general: 'COMPLETADO',
    });
  }, 30_000);

  it('si un indicador no se puede guardar, persiste los demás y el reintento lo completa una sola vez', async () => {
    const id = randomUUID();
    await crearEstudiante(id);
    const entrada = await escribir(
      id,
      'NO_SEGURO',
      null,
      fecha(hoy, '00:00:00'),
    );
    await prisma.$queryRaw`SELECT r_id_trabajo FROM seguimiento.fn_encolar_recalculo(${id}::uuid, 'NUEVA_ENTRADA_DIARIO', ${entrada}::uuid, interval '0')`;
    await prisma.$executeRaw`
      CREATE FUNCTION seguimiento.fn_fallar_distribucion_rf60_prueba() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'Fallo de guardado simulado';
      END;
      $$`;
    await prisma.$executeRaw`
      CREATE TRIGGER trg_fallar_distribucion_rf60_prueba BEFORE INSERT ON seguimiento.distribuciones_emocionales
      FOR EACH STATEMENT EXECUTE FUNCTION seguimiento.fn_fallar_distribucion_rf60_prueba()`;
    const motor = modulo.get(ProcesarRecalculoUseCase);
    try {
      await expect(motor.procesarSiguiente()).resolves.toBe(true);
    } finally {
      await prisma.$executeRaw`DROP TRIGGER trg_fallar_distribucion_rf60_prueba ON seguimiento.distribuciones_emocionales`;
      await prisma.$executeRaw`DROP FUNCTION seguimiento.fn_fallar_distribucion_rf60_prueba()`;
    }
    const [fallo] = await prisma.$queryRaw<object[]>`
      SELECT (SELECT count(*)::int FROM seguimiento.patrones_craving WHERE id_usuario = ${id}::uuid) AS patrones,
        (SELECT estado::text FROM seguimiento.estado_indicadores
          WHERE id_usuario = ${id}::uuid AND indicador = 'DISTRIBUCION_EMOCIONAL') AS distribucion,
        (SELECT estado::text FROM seguimiento.cola_recalculo WHERE id_usuario = ${id}::uuid) AS trabajo,
        (SELECT estado::text FROM seguimiento.bitacora_recalculo WHERE id_usuario = ${id}::uuid) AS bitacora`;
    expect(fallo).toEqual({
      patrones: 1,
      distribucion: 'ERROR_CALCULO',
      trabajo: 'ERROR_REINTENTO',
      bitacora: 'PARCIAL',
    });
    await prisma.$executeRaw`UPDATE seguimiento.cola_recalculo SET disponible_desde = now() WHERE id_usuario = ${id}::uuid`;
    expect(
      (
        await Promise.all([
          motor.procesarSiguiente(),
          motor.procesarSiguiente(),
        ])
      ).sort(),
    ).toEqual([false, true]);
    const [exito] = await prisma.$queryRaw<object[]>`
      SELECT (SELECT estado::text FROM seguimiento.estado_indicadores
          WHERE id_usuario = ${id}::uuid AND indicador = 'DISTRIBUCION_EMOCIONAL') AS distribucion,
        (SELECT count(*)::int FROM seguimiento.bitacora_recalculo WHERE id_usuario = ${id}::uuid AND estado = 'EXITOSO') AS exitosos`;
    expect(exito).toEqual({ distribucion: 'ACTUALIZADO', exitosos: 1 });
  }, 30_000);
});
