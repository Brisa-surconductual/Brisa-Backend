import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { DiarioModule } from '../../src/modules/diario/diario.module';
import { ProcesoProgramadoRepository } from '../../src/modules/seguimiento/application/ports/proceso-programado.repository';
import { EjecutarProcesoDiarioUseCase } from '../../src/modules/seguimiento/application/use-cases/ejecutar-proceso-diario.use-case';
import {
  diaColombia,
  moverDia,
} from '../../src/modules/seguimiento/domain/consumo/frecuencia-consumo.calculador';
import { SeguimientoModule } from '../../src/modules/seguimiento/seguimiento.module';

const urlPruebas = process.env.RF75_TEST_DATABASE_URL;
const conPostgres = urlPruebas ? describe : describe.skip;

conPostgres('RF-75: proceso programado diario (HU #473)', () => {
  let propietario: PrismaService;
  let backend: PrismaService;
  let modulo: TestingModule;

  const hoy = diaColombia(new Date());
  const inicio = moverDia(hoy, -10);
  const cronograma = randomUUID();
  const cerrada = randomUUID();
  const abierta = randomUUID();
  const estudiante = randomUUID();
  const sinCronograma = randomUUID();

  beforeAll(async () => {
    const url = new URL(urlPruebas!);
    if (
      url.hostname !== '127.0.0.1' ||
      !/^\/brisa_rf(469|75)_[a-z0-9_]+$/u.test(url.pathname)
    ) {
      throw new Error('RF-75 requiere una base desechable local.');
    }
    const previa = process.env.DATABASE_URL;
    try {
      process.env.DATABASE_URL = url.toString();
      propietario = new PrismaService();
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
        // Aporta las fuentes del diario que usa la adherencia.
        DiarioModule,
        SeguimientoModule,
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(backend)
      .compile();

    const comienzo = new Date(`${inicio}T00:00:00-05:00`);
    // Solo puede haber un consentimiento vigente: ambos usuarios aceptan el mismo.
    const consentimiento = randomUUID();
    await propietario.$executeRaw`
      INSERT INTO usuario.consentimientos (id_consentimiento, version_consentimiento, url_contenido, titulo)
      VALUES (${consentimiento}::uuid, ${'rf75-' + consentimiento.slice(0, 8)}, 'https://example.invalid/c', 'Consentimiento de prueba')`;
    for (const id of [estudiante, sinCronograma]) {
      await propietario.$executeRaw`
        INSERT INTO usuario.usuarios (id_usuario, correo_electronico, contrasena_hash, rol, estado_registro,
          consentimiento_aceptado, registro_consumo_aceptado, id_consentimiento)
        VALUES (${id}::uuid, ${id + '@example.invalid'}, 'fixture', 'ESTUDIANTE', 'REGISTRO_COMPLETO',
          true, true, ${consentimiento}::uuid)`;
    }
    await propietario.$executeRaw`
      INSERT INTO cronograma.cronogramas (id_cronograma, nombre_cronograma, estado, fecha_activacion)
      VALUES (${cronograma}::uuid, ${'RF75 ' + cronograma.slice(0, 8)}, 'ACTIVO', ${comienzo})`;
    await propietario.$executeRaw`
      INSERT INTO cronograma.unidades_temporales (id_unidad_temporal, id_cronograma, nombre_unidad, orden_unidad, fecha_inicio, fecha_fin)
      VALUES (${cerrada}::uuid, ${cronograma}::uuid, 'Cerrada', 1, ${inicio}::date, ${moverDia(hoy, -3)}::date),
        (${abierta}::uuid, ${cronograma}::uuid, 'Abierta', 2, ${moverDia(hoy, -2)}::date, ${moverDia(hoy, 4)}::date)`;
    await propietario.$executeRaw`
      INSERT INTO cronograma.cronogramas_usuario (id_usuario, id_cronograma, fecha_inicio_usuario)
      VALUES (${estudiante}::uuid, ${cronograma}::uuid, ${comienzo})`;
    await propietario.$executeRaw`DELETE FROM seguimiento.cola_recalculo`;
  }, 60_000);

  afterAll(async () => {
    await modulo?.close();
    await backend?.$disconnect();
    await propietario?.$disconnect();
  });

  const ejecutar = () => modulo.get(EjecutarProcesoDiarioUseCase).execute();
  const ultima = () => propietario.$queryRaw<object[]>`
    SELECT estado::text, usuarios_omitidos, usuarios_fallidos, unidades_cerradas
    FROM seguimiento.ejecuciones_programadas ORDER BY fecha_inicio DESC LIMIT 1`;
  const cierres = () => propietario.$queryRaw<object[]>`
    SELECT id_unidad_temporal, racha_al_cierre, sin_participacion
    FROM seguimiento.cierres_unidad WHERE id_usuario = ${estudiante}::uuid`;
  // RF-75: sin chat ni diario entre sus fechas, la unidad se cierra marcada.
  const cierreSinParticipacion = {
    id_unidad_temporal: cerrada,
    racha_al_cierre: 0,
    sin_participacion: true,
  };

  it('cierra como sin participación la unidad terminada de quien nunca usó la app', async () => {
    await ejecutar();

    await expect(cierres()).resolves.toEqual([cierreSinParticipacion]);
    // RF-69: el puntaje se calcula igual y queda observado; RF-70 lo clasifica.
    await expect(
      propietario.$queryRaw`
        SELECT p.puntaje::float AS puntaje, n.nivel::text AS nivel,
          p.observacion_calculo::text LIKE '%UNIDAD_SIN_PARTICIPACION%' AS observado
        FROM seguimiento.puntajes_progreso p
        JOIN seguimiento.niveles_progreso n USING (id_usuario, id_unidad_temporal)
        WHERE id_usuario = ${estudiante}::uuid AND id_unidad_temporal = ${cerrada}::uuid`,
    ).resolves.toEqual([{ puntaje: 0, nivel: 'INICIAL', observado: true }]);
    await expect(
      propietario.$queryRaw`
        SELECT a.tipo_valor::text AS adherencia, t.tipo_valor::text AS tendencia
        FROM seguimiento.adherencia_global a
        JOIN seguimiento.tendencias_consumo t USING (id_usuario, id_unidad_temporal)
        WHERE id_usuario = ${estudiante}::uuid AND id_unidad_temporal = ${cerrada}::uuid`,
    ).resolves.toEqual([{ adherencia: 'DEFINITIVO', tendencia: 'DEFINITIVO' }]);
    await expect(ultima()).resolves.toMatchObject([
      { estado: 'COMPLETADA', usuarios_fallidos: 0, unidades_cerradas: 1 },
    ]);
    await expect(
      propietario.$queryRaw`
        SELECT resultado::text FROM seguimiento.ejecuciones_usuario
        WHERE id_usuario IN (${estudiante}::uuid, ${sinCronograma}::uuid)`,
    ).resolves.toEqual([{ resultado: 'EXITOSO' }]);
    await expect(
      propietario.$queryRaw`
        SELECT count(*)::int AS total FROM seguimiento.bitacora_recalculo
        WHERE tipo_proceso = 'PROCESO_PROGRAMADO' AND id_evento_origen = (
          SELECT id_ejecucion FROM seguimiento.ejecuciones_programadas
          ORDER BY fecha_inicio DESC LIMIT 1)`,
    ).resolves.toEqual([{ total: 1 }]);
  }, 60_000);

  it('repetirlo el mismo día omite al estudiante y conserva el cierre', async () => {
    await ejecutar();

    await expect(cierres()).resolves.toEqual([cierreSinParticipacion]);
    await expect(ultima()).resolves.toMatchObject([
      { estado: 'COMPLETADA', unidades_cerradas: 0 },
    ]);
    const [{ usuarios_omitidos }] = (await ultima()) as {
      usuarios_omitidos: number;
    }[];
    expect(usuarios_omitidos).toBeGreaterThan(0);
  }, 60_000);

  it('distingue el cálculo pendiente, el fallido y el terminado', async () => {
    const repositorio = modulo.get(ProcesoProgramadoRepository);
    const consultar = () => repositorio.estadoRecalculo([sinCronograma]);
    await propietario.$executeRaw`DELETE FROM seguimiento.cola_recalculo`;

    await repositorio.encolar(sinCronograma, false);
    await expect(consultar()).resolves.toEqual({
      pendientes: [sinCronograma],
      fallidos: [],
    });

    await propietario.$executeRaw`
      UPDATE seguimiento.cola_recalculo SET estado = 'ERROR_REINTENTO', ultimo_error = 'FALLO_CALCULO'
      WHERE id_usuario = ${sinCronograma}::uuid`;
    await expect(consultar()).resolves.toEqual({
      pendientes: [],
      fallidos: [sinCronograma],
    });

    await propietario.$executeRaw`
      UPDATE seguimiento.cola_recalculo SET estado = 'COMPLETADO', ultimo_error = NULL
      WHERE id_usuario = ${sinCronograma}::uuid`;
    await expect(consultar()).resolves.toEqual({
      pendientes: [],
      fallidos: [],
    });
  });

  it('no admite dos ejecuciones y libera la que quedó colgada', async () => {
    const repositorio = modulo.get(ProcesoProgramadoRepository);
    const primera = await repositorio.iniciar(hoy);
    expect(primera).not.toBeNull();
    await expect(repositorio.iniciar(hoy)).resolves.toBeNull();
    await expect(repositorio.liberarColgadas(3_600_000)).resolves.toBe(0);

    await expect(repositorio.liberarColgadas(0)).resolves.toBe(1);
    await expect(repositorio.completadaEn(hoy)).resolves.toBe(true);
    await expect(repositorio.completadaEn('2000-01-01')).resolves.toBe(false);
    // Hoy ya hubo una ejecución completada: no hay nada que reanudar.
    await expect(repositorio.interrumpidaEn(hoy)).resolves.toBe(false);

    const cortada = await repositorio.iniciar('2000-01-01');
    expect(cortada).not.toBeNull();
    await expect(repositorio.interrumpidaEn('2000-01-01')).resolves.toBe(true);
    await repositorio.liberarColgadas(0);
    await expect(repositorio.interrumpidaEn('2000-01-01')).resolves.toBe(true);
  });
});
