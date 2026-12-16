import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { DiarioModule } from '../../src/modules/diario/diario.module';
import { ProcesarMetricasDiarioUseCase } from '../../src/modules/diario/application/use-cases/procesar-metricas-diario.use-case';
import { ProcesarRecalculoUseCase } from '../../src/modules/seguimiento/application/use-cases/procesar-recalculo.use-case';
import { ConsultarAdherenciaGlobalUseCase } from '../../src/modules/seguimiento/application/use-cases/consultar-adherencia-global.use-case';
import {
  diaColombia,
  moverDia,
} from '../../src/modules/seguimiento/domain/consumo/frecuencia-consumo.calculador';

const urlPruebas = process.env.RF65_TEST_DATABASE_URL;
const conPostgres = urlPruebas ? describe : describe.skip;
const fecha = (dia: string) => new Date(`${dia}T00:00:00-05:00`);

interface UnidadPrueba {
  id: string;
  flujo: string;
  inicio: string;
  fin: string;
}

conPostgres('Indicadores RF-65, RF-66 y RF-67 con PostgreSQL', () => {
  let propietario: PrismaService;
  let backend: PrismaService;
  let modulo: TestingModule;
  let motor: ProcesarRecalculoUseCase;
  const consentimiento = randomUUID();
  const psicologia = randomUUID();
  const hoy = diaColombia(new Date());
  const inicioAbierta = moverDia(hoy, -2);

  beforeAll(async () => {
    const url = new URL(urlPruebas!);
    if (
      url.hostname !== '127.0.0.1' ||
      !/^\/brisa_rf65_[a-z0-9_]+$/u.test(url.pathname)
    ) {
      throw new Error(
        'Adherencia requiere una base desechable brisa_rf65_* de localhost.',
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
    modulo = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot({ global: true }), DiarioModule],
    })
      .overrideProvider(PrismaService)
      .useValue(backend)
      .compile();
    motor = modulo.get(ProcesarRecalculoUseCase);

    await propietario.$executeRaw`
      INSERT INTO usuario.consentimientos (id_consentimiento, version_consentimiento, url_contenido, titulo)
      VALUES (${consentimiento}::uuid, ${'rf65-' + consentimiento.slice(0, 8)}, 'https://example.invalid/consentimiento', 'Consentimiento de prueba')`;
    await propietario.$executeRaw`
      INSERT INTO usuario.usuarios (id_usuario, correo_electronico, contrasena_hash, rol, estado_registro,
        consentimiento_aceptado, registro_consumo_aceptado, id_consentimiento)
      VALUES (${psicologia}::uuid, ${psicologia + '@example.invalid'}, 'fixture', 'ADMINISTRATIVO', 'REGISTRO_COMPLETO',
        true, true, ${consentimiento}::uuid)`;
  }, 60_000);

  afterAll(async () => {
    await modulo?.close();
    await backend?.$disconnect();
    await propietario?.$disconnect();
  });

  async function prepararPrograma(totalUnidades: number) {
    const estudiante = randomUUID();
    const cronograma = randomUUID();
    const inicio = moverDia(inicioAbierta, -7 * (totalUnidades - 1));
    const unidades: UnidadPrueba[] = Array.from(
      { length: totalUnidades },
      (_, indice) => ({
        id: randomUUID(),
        flujo: randomUUID(),
        inicio: moverDia(inicio, indice * 7),
        fin: moverDia(inicio, indice * 7 + 6),
      }),
    );
    await propietario.$executeRaw`
      INSERT INTO usuario.usuarios (id_usuario, correo_electronico, contrasena_hash, rol, estado_registro,
        consentimiento_aceptado, registro_consumo_aceptado, id_consentimiento)
      VALUES (${estudiante}::uuid, ${estudiante + '@example.invalid'}, 'fixture', 'ESTUDIANTE', 'REGISTRO_COMPLETO',
        true, true, ${consentimiento}::uuid)`;
    await propietario.$executeRaw`
      INSERT INTO cronograma.cronogramas (id_cronograma, nombre_cronograma, estado, fecha_activacion)
      VALUES (${cronograma}::uuid, 'RF65 local', 'ACTIVO', ${fecha(inicio)})`;
    for (const [indice, unidad] of unidades.entries()) {
      await propietario.$executeRaw`
        INSERT INTO cronograma.unidades_temporales (id_unidad_temporal, id_cronograma, nombre_unidad, orden_unidad, fecha_inicio, fecha_fin)
        VALUES (${unidad.id}::uuid, ${cronograma}::uuid, ${`Unidad ${indice + 1}`}, ${indice + 1}::int,
          ${unidad.inicio}::date, ${unidad.fin}::date)`;
      await propietario.$executeRaw`
        INSERT INTO chat.flujo_conversacion (id_flujo, nombre, modalidad, estado, fecha_publicacion, id_unidad_temporal, creado_por)
        VALUES (${unidad.flujo}::uuid, ${`Flujo RF65 ${indice + 1}`}, 'GRUPAL', 'PUBLICADO', ${fecha(inicio)},
          ${unidad.id}::uuid, ${psicologia}::uuid)`;
    }
    await propietario.$executeRaw`
      INSERT INTO cronograma.cronogramas_usuario (id_usuario, id_cronograma, fecha_inicio_usuario)
      VALUES (${estudiante}::uuid, ${cronograma}::uuid, ${fecha(inicio)})`;
    return { estudiante, unidades };
  }

  const unidad = (estudiante: string, idUnidad: string) => ({
    id_usuario_id_unidad_temporal: {
      id_usuario: estudiante,
      id_unidad_temporal: idUnidad,
    },
  });

  /** Da por cumplida la ventana de desduplicación y procesa el trabajo. */
  async function calcular(estudiante: string): Promise<boolean> {
    await propietario.$executeRaw`
      UPDATE seguimiento.cola_recalculo SET disponible_desde = now()
      WHERE id_usuario = ${estudiante}::uuid AND estado = 'PENDIENTE'`;
    return motor.procesarSiguiente();
  }

  const fuentesPendientes = async (estudiante: string) => {
    const [fila] = await propietario.$queryRaw<{ fuentes: string[] }[]>`
      SELECT fuentes::text[] FROM seguimiento.cola_recalculo
      WHERE id_usuario = ${estudiante}::uuid AND estado = 'PENDIENTE'`;
    return fila?.fuentes ?? [];
  };

  async function crearCierre(
    estudiante: string,
    unidad: UnidadPrueba,
  ): Promise<string> {
    const id = randomUUID();
    await propietario.$executeRaw`
      INSERT INTO chat.sesiones (id_sesion, id_usuario, id_flujo_conversacional,
        version_arbol_utilizada, modalidad_activa, fecha_inicio, fecha_ultima_interaccion)
      VALUES (${id}::uuid, ${estudiante}::uuid, ${unidad.flujo}::uuid, 1, 'GRUPAL', ${fecha(unidad.inicio)}, ${fecha(unidad.inicio)})`;
    await propietario.$executeRaw`
      INSERT INTO chat.estado_sesiones (id_sesion, estado_actual, fecha_completada)
      VALUES (${id}::uuid, 'COMPLETADA', ${fecha(unidad.inicio)})`;
    return id;
  }

  async function consolidar(
    estudiante: string,
    unidad: UnidadPrueba,
    id: string,
    estado: 'COMPLETADA' | 'ABANDONADA',
  ) {
    const origen = estado === 'COMPLETADA' ? 'CIERRE_SESION' : 'ABANDONO';
    await backend.$executeRaw`
      INSERT INTO seguimiento.sesiones_chat (id_sesion, id_usuario, tipo_sesion, estado_cierre, origen, modalidad,
        fecha_inicio, fecha_fin, id_unidad_temporal, estado_unidad)
      VALUES (${id}::uuid, ${estudiante}::uuid, 'REGULAR', ${estado}::seguimiento.estado_cierre_sesion_enum,
        ${origen}::seguimiento.origen_consolidacion_enum, 'GRUPAL', ${fecha(unidad.inicio)},
        ${fecha(unidad.inicio)}, ${unidad.id}::uuid, 'ASIGNADA')`;
  }

  async function registrarUsoDiario(estudiante: string) {
    const [entrada] = await backend.$queryRaw<{ id_entrada: string }[]>`
      SELECT id_entrada FROM diario.registrar_entrada(${estudiante}::uuid, 'Entrada del estudiante',
        'NEUTRO'::varchar, 2::smallint, false, NULL::uuid, NULL::integer)`;
    const [evento] = await propietario.$queryRaw<{ id: string }[]>`
      SELECT id_evento::text AS id FROM diario.eventos_entrada WHERE id_entrada = ${entrada.id_entrada}::uuid`;
    await modulo
      .get(ProcesarMetricasDiarioUseCase)
      .execute(estudiante, [evento.id], 6);
  }

  it('persiste 3 de 4 sesiones y el índice con los pesos reescalados al corte de la unidad', async () => {
    const { estudiante, unidades } = await prepararPrograma(4);
    const [, segunda, tercera, actual] = unidades;
    for (const completada of [segunda, tercera, actual]) {
      const sesion = await crearCierre(estudiante, completada);
      await consolidar(estudiante, completada, sesion, 'COMPLETADA');
    }
    await registrarUsoDiario(estudiante);
    await expect(fuentesPendientes(estudiante)).resolves.toContain(
      'NUEVA_ENTRADA_DIARIO',
    );
    await expect(calcular(estudiante)).resolves.toBe(true);

    const where = unidad(estudiante, actual.id);
    const sesiones = await propietario.adherencia_sesiones.findUniqueOrThrow({
      where,
    });
    expect(sesiones).toMatchObject({
      programadas: 4,
      completadas: 3,
      advertencia_inconsistencia: false,
    });
    expect(Number(sesiones.porcentaje)).toBe(75);

    const uso = await propietario.uso_diario.findUniqueOrThrow({ where });
    expect(uso).toMatchObject({
      frecuencia_uso: 1,
      referencia_utilizada: 'OPTIMO',
    });
    expect(Number(uso.porcentaje)).toBe(14.3);

    const global = await propietario.adherencia_global.findUniqueOrThrow({
      where,
    });
    expect(global).toMatchObject({
      tipo_valor: 'PROVISIONAL',
      pesos_efectivos: { chat: 0.625, diario: 0.375 },
      causa_gamificacion: 'FUENTE_NO_DISPONIBLE',
      causa_notificaciones: 'FUENTE_NO_DISPONIBLE',
    });
    expect(Number(global.indice)).toBe(52.2);
    await expect(
      modulo
        .get(ConsultarAdherenciaGlobalUseCase)
        .execute(estudiante, actual.id),
    ).resolves.toMatchObject({
      codigo_indicador: 'RF-67',
      indice_adherencia_global: 52.2,
      componentes: {
        chat: { valor: 75 },
        diario: { valor: 14.3 },
      },
      pesos_efectivos: { chat: 0.625, diario: 0.375 },
    });
  }, 60_000);

  it('persiste el cálculo y conserva el último uso del diario cuando RF-51 no responde', async () => {
    const { estudiante, unidades } = await prepararPrograma(2);
    const [cerrada, abierta] = unidades;
    // Asignar el cronograma guardó la fila y dejó su evento en la cola.
    await expect(fuentesPendientes(estudiante)).resolves.toEqual([
      'RECALCULO_PROGRAMADO',
    ]);
    await expect(calcular(estudiante)).resolves.toBe(true);
    await expect(propietario.$queryRaw`
      SELECT proximo_cierre FROM seguimiento.agenda_cierres WHERE id_usuario = ${estudiante}::uuid
    `).resolves.toEqual([{ proximo_cierre: fecha(moverDia(hoy, 5)) }]);
    const definitiva = await propietario.adherencia_global.findUniqueOrThrow({
      where: unidad(estudiante, cerrada.id),
    });
    expect(definitiva.tipo_valor).toBe('DEFINITIVO');
    expect(Number(definitiva.indice)).toBe(0);
    const sinSesiones = await propietario.adherencia_sesiones.findUniqueOrThrow(
      { where: unidad(estudiante, abierta.id) },
    );
    expect(sinSesiones).toMatchObject({ programadas: 1, completadas: 0 });

    const chat = await crearCierre(estudiante, abierta);
    await backend.$executeRaw`
      SELECT seguimiento.fn_encolar_recalculo(${estudiante}::uuid, 'NUEVA_SESION_CHAT', ${chat}::uuid, interval '0 seconds')`;
    await expect(calcular(estudiante)).resolves.toBe(true);
    const pendiente = await propietario.estado_indicadores.findUniqueOrThrow({
      where: {
        id_usuario_indicador: {
          id_usuario: estudiante,
          indicador: 'ADHERENCIA_SESIONES',
        },
      },
    });
    expect(pendiente.estado).toBe('DESACTUALIZADO');

    await consolidar(estudiante, abierta, chat, 'COMPLETADA');
    for (let restante = 2; restante > 0; restante--) {
      const sesion = await crearCierre(estudiante, abierta);
      await consolidar(estudiante, abierta, sesion, 'COMPLETADA');
    }
    // Una sesión abandonada tiene origen válido y no entra en RF-65.
    const abandonada = randomUUID();
    await propietario.$executeRaw`
      INSERT INTO chat.sesiones (id_sesion, id_usuario, id_flujo_conversacional,
        version_arbol_utilizada, modalidad_activa, fecha_inicio)
      VALUES (${abandonada}::uuid, ${estudiante}::uuid, ${abierta.flujo}::uuid, 1, 'GRUPAL', ${fecha(abierta.inicio)})`;
    await consolidar(estudiante, abierta, abandonada, 'ABANDONADA');

    await registrarUsoDiario(estudiante);
    await expect(fuentesPendientes(estudiante)).resolves.toContain(
      'NUEVA_ENTRADA_DIARIO',
    );
    await expect(calcular(estudiante)).resolves.toBe(true);
    const sesiones = await propietario.adherencia_sesiones.findUniqueOrThrow({
      where: unidad(estudiante, abierta.id),
    });
    expect(sesiones).toMatchObject({
      completadas: 3,
      programadas: 2,
      advertencia_inconsistencia: true,
    });
    expect(Number(sesiones.porcentaje)).toBe(100);
    const uso = await propietario.uso_diario.findUniqueOrThrow({
      where: unidad(estudiante, abierta.id),
    });
    expect(uso).toMatchObject({
      frecuencia_uso: 1,
      referencia_utilizada: 'OPTIMO',
    });
    expect(Number(uso.porcentaje)).toBe(14.3);
    const global = await propietario.adherencia_global.findUniqueOrThrow({
      where: unidad(estudiante, abierta.id),
    });
    expect(global).toMatchObject({
      tipo_valor: 'PROVISIONAL',
      pesos_efectivos: { chat: 0.625, diario: 0.375 },
      causa_gamificacion: 'FUENTE_NO_DISPONIBLE',
      causa_notificaciones: 'FUENTE_NO_DISPONIBLE',
    });
    expect(Number(global.indice)).toBe(67.9);
    await expect(
      modulo
        .get(ConsultarAdherenciaGlobalUseCase)
        .execute(estudiante, abierta.id),
    ).resolves.toMatchObject({
      codigo_indicador: 'RF-67',
      id_usuario: estudiante,
      id_unidad_temporal: abierta.id,
      indice_adherencia_global: 67.9,
      componentes: {
        chat: { valor: 100 },
        diario: { valor: 14.3 },
        gamificacion: { valor: null, causa: 'FUENTE_NO_DISPONIBLE' },
        notificaciones: { valor: null, causa: 'FUENTE_NO_DISPONIBLE' },
      },
      pesos_efectivos: { chat: 0.625, diario: 0.375 },
      tipo_valor: 'PROVISIONAL',
      version_regla: 'RF-67_v2.1',
    });

    await propietario.$executeRaw`UPDATE cronograma.modulos_sistema SET activo = false WHERE codigo_modulo = 'SEGUIM'`;
    await backend.$executeRaw`
      SELECT seguimiento.fn_encolar_recalculo(${estudiante}::uuid, 'RECALCULO_PROGRAMADO', NULL, interval '0 seconds')`;
    await expect(calcular(estudiante)).resolves.toBe(true);
    await expect(
      propietario.uso_diario.findUniqueOrThrow({
        where: unidad(estudiante, abierta.id),
      }),
    ).resolves.toEqual(uso);
    const estado = await propietario.estado_indicadores.findUniqueOrThrow({
      where: {
        id_usuario_indicador: {
          id_usuario: estudiante,
          indicador: 'USO_DIARIO',
        },
      },
    });
    expect(estado.estado).toBe('DESACTUALIZADO');
    await expect(
      propietario.adherencia_global.findUniqueOrThrow({
        where: unidad(estudiante, cerrada.id),
      }),
    ).resolves.toEqual(definitiva);
    const auditoria = await propietario.bitacora_recalculo.count({
      where: { id_usuario: estudiante, tipo_proceso: 'RECALCULO' },
    });
    expect(auditoria).toBe(4);
  }, 60_000);
});
