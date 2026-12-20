import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { setTimeout as esperar } from 'node:timers/promises';
import { PrismaService } from '../../prisma/prisma.service';
import { DiarioModule } from '../../src/modules/diario/diario.module';
import { ColaRecalculoRepository } from '../../src/modules/seguimiento/application/ports/cola-recalculo.repository';
import { ConsumoRepository } from '../../src/modules/seguimiento/application/ports/consumo.repository';
import { ProcesoProgramadoRepository } from '../../src/modules/seguimiento/application/ports/proceso-programado.repository';
import { ProcesarRecalculoUseCase } from '../../src/modules/seguimiento/application/use-cases/procesar-recalculo.use-case';
import {
  diaColombia,
  moverDia,
} from '../../src/modules/seguimiento/domain/consumo/frecuencia-consumo.calculador';
import { SeguimientoModule } from '../../src/modules/seguimiento/seguimiento.module';

const urlPruebas = process.env.RF75_TEST_DATABASE_URL;
const conPostgres = urlPruebas ? describe : describe.skip;

const SEMANA_MS = 7 * 86_400_000;
const MARGEN_MS = 8_000;

conPostgres('RF-75: cierre a la hora efectiva de fin de la unidad', () => {
  let propietario: PrismaService;
  let backend: PrismaService;
  let modulo: TestingModule;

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
        DiarioModule,
        SeguimientoModule,
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(backend)
      .compile();
  }, 60_000);

  afterAll(async () => {
    await modulo?.close();
    await backend?.$disconnect();
    await propietario?.$disconnect();
  });

  /** Estudiante cuya primera unidad, de una semana, termina en unos segundos. */
  async function preparar(totalUnidades: 1 | 2) {
    const estudiante = randomUUID();
    const cronograma = randomUUID();
    const consentimiento = randomUUID();
    const unidades = Array.from({ length: totalUnidades }, () => randomUUID());
    const fin = new Date(Date.now() + MARGEN_MS);
    const comienzo = new Date(fin.getTime() - SEMANA_MS);
    const primerDia = diaColombia(comienzo);
    await propietario.$executeRaw`
      INSERT INTO usuario.consentimientos (id_consentimiento, version_consentimiento, url_contenido, titulo)
      VALUES (${consentimiento}::uuid, ${'hf-' + consentimiento.slice(0, 8)}, 'https://example.invalid/c', 'Consentimiento de prueba')`;
    await propietario.$executeRaw`
      INSERT INTO usuario.usuarios (id_usuario, correo_electronico, contrasena_hash, rol, estado_registro,
        consentimiento_aceptado, registro_consumo_aceptado, id_consentimiento)
      VALUES (${estudiante}::uuid, ${estudiante + '@example.invalid'}, 'fixture', 'ESTUDIANTE', 'REGISTRO_COMPLETO',
        true, true, ${consentimiento}::uuid)`;
    await propietario.$executeRaw`
      INSERT INTO cronograma.cronogramas (id_cronograma, nombre_cronograma, estado, fecha_activacion)
      VALUES (${cronograma}::uuid, ${'HF ' + cronograma.slice(0, 8)}, 'ACTIVO', ${comienzo})`;
    for (const [i, id] of unidades.entries()) {
      await propietario.$executeRaw`
        INSERT INTO cronograma.unidades_temporales (id_unidad_temporal, id_cronograma, nombre_unidad, orden_unidad, fecha_inicio, fecha_fin)
        VALUES (${id}::uuid, ${cronograma}::uuid, ${'Unidad ' + (i + 1)}, ${i + 1},
          ${moverDia(primerDia, 7 * i)}::date, ${moverDia(primerDia, 7 * i + 6)}::date)`;
    }
    await propietario.$executeRaw`
      INSERT INTO cronograma.cronogramas_usuario (id_usuario, id_cronograma, fecha_inicio_usuario)
      VALUES (${estudiante}::uuid, ${cronograma}::uuid, ${comienzo})`;
    await propietario.$executeRaw`DELETE FROM seguimiento.cola_recalculo`;
    return { estudiante, unidades, fin };
  }

  const procesar = async () => {
    const motor = modulo.get(ProcesarRecalculoUseCase);
    while (await motor.procesarSiguiente()) continue;
  };
  const agenda = async (id: string) => {
    const [fila] = await propietario.$queryRaw<{ proximo: Date }[]>`
      SELECT proximo_cierre AS proximo FROM seguimiento.agenda_cierres
      WHERE id_usuario = ${id}::uuid`;
    return fila?.proximo ?? null;
  };
  const cierres = (id: string) => propietario.$queryRaw<object[]>`
    SELECT c.id_unidad_temporal, t.tipo_valor::text AS tendencia, a.tipo_valor::text AS adherencia
    FROM seguimiento.cierres_unidad c
    JOIN seguimiento.tendencias_consumo t USING (id_usuario, id_unidad_temporal)
    JOIN seguimiento.adherencia_global a USING (id_usuario, id_unidad_temporal)
    WHERE c.id_usuario = ${id}::uuid`;

  it('el consumo reportado antes de la hora de fin cuenta para la unidad que termina', async () => {
    const { estudiante, unidades, fin } = await preparar(1);
    const sesion = randomUUID();
    const reportes = [
      { capturado: new Date(fin.getTime() - 60_000), valor: 5 },
      { capturado: new Date(fin.getTime() + 60_000), valor: 2 },
    ];
    const flujo = randomUUID();
    const nodo = randomUUID();
    await propietario.$executeRaw`INSERT INTO chat.tipo_nodo (nombre) VALUES ('PREGUNTA') ON CONFLICT (nombre) DO NOTHING`;
    await propietario.$executeRaw`
      INSERT INTO chat.flujo_conversacion (id_flujo, nombre, modalidad, version, creado_por)
      VALUES (${flujo}::uuid, ${'HF ' + flujo.slice(0, 8)}, 'GRUPAL', 1, ${estudiante}::uuid)`;
    await propietario.$executeRaw`
      INSERT INTO chat.nodos (id_nodo, id_flujo, id_tipo_nodo, contenido, creado_por)
      SELECT ${nodo}::uuid, ${flujo}::uuid, id_tipo_nodo, '{"texto":"Prueba"}', ${estudiante}::uuid
      FROM chat.tipo_nodo WHERE nombre = 'PREGUNTA'`;
    await propietario.$executeRaw`
      INSERT INTO chat.sesiones (id_sesion, id_usuario, id_flujo_conversacional, version_arbol_utilizada,
        modalidad_activa, id_nodo_actual, fecha_inicio, fecha_ultima_interaccion)
      VALUES (${sesion}::uuid, ${estudiante}::uuid, ${flujo}::uuid, 1, 'GRUPAL', ${nodo}::uuid,
        ${reportes[0].capturado}, ${reportes[0].capturado})`;
    await propietario.$executeRaw`
      INSERT INTO seguimiento.sesiones_chat (id_sesion, id_usuario, tipo_sesion, estado_cierre, origen,
        modalidad, fecha_inicio, fecha_fin, id_unidad_temporal, estado_unidad, total_variables, id_unidad_flujo)
      VALUES (${sesion}::uuid, ${estudiante}::uuid, 'REGULAR', 'COMPLETADA', 'CIERRE_SESION', 'GRUPAL',
        ${reportes[0].capturado}, ${reportes[0].capturado}, ${unidades[0]}::uuid, 'ASIGNADA', 2, ${unidades[0]}::uuid)`;
    for (const [i, { capturado, valor }] of reportes.entries()) {
      const interaccion = randomUUID();
      await propietario.$executeRaw`
        INSERT INTO chat.interacciones (id_interaccion, id_sesion, id_nodo, secuencia, timestamp_interaccion, fecha_creacion)
        VALUES (${interaccion}::uuid, ${sesion}::uuid, ${nodo}::uuid, ${i + 1}, ${capturado}, ${capturado})`;
      await propietario.$executeRaw`
        INSERT INTO seguimiento.variables_sesion (id_interaccion, id_sesion, id_usuario, codigo_variable, valor,
          fuera_de_rango, timestamp_interaccion, fecha_creacion_origen, fecha_dia_local, estado_etiquetado,
          id_unidad_temporal, estado_unidad)
        VALUES (${interaccion}::uuid, ${sesion}::uuid, ${estudiante}::uuid, 'FRECUENCIA_VAPEO',
          ${String(valor)}::jsonb, false, ${capturado}, ${capturado}, ${diaColombia(capturado)}::date,
          'PENDIENTE_PERFIL', ${unidades[0]}::uuid, 'ASIGNADA')`;
    }

    const leidos = await modulo
      .get(ConsumoRepository)
      .obtenerReportes(estudiante);

    expect(
      leidos
        .sort((a, b) => a.capturado.getTime() - b.capturado.getTime())
        .map((r) => [r.valor, r.unidad_terminada]),
    ).toEqual([
      [5, false],
      [2, true],
    ]);
  }, 60_000);

  it('un recálculo posterior no corre una cita de cierre ya vencida', async () => {
    const { estudiante } = await preparar(1);
    const cola = modulo.get(ColaRecalculoRepository);
    const vencida = new Date(Date.now() - 60_000);
    await cola.agendarCierre(estudiante, vencida);

    await cola.agendarCierre(estudiante, new Date(Date.now() + SEMANA_MS));
    await expect(agenda(estudiante)).resolves.toEqual(vencida);
    await cola.agendarCierre(estudiante, null);
    await expect(agenda(estudiante)).resolves.toEqual(vencida);
  }, 60_000);

  it.each([
    ['con unidad siguiente', 2 as const],
    ['última del programa', 1 as const],
  ])(
    '%s: se agenda la hora de fin y al llegar se cierra en la misma ejecución',
    async (_caso, total) => {
      const { estudiante, unidades, fin } = await preparar(total);

      await modulo.get(ProcesoProgramadoRepository).encolar(estudiante, false);
      await procesar();
      await expect(cierres(estudiante)).resolves.toEqual([]);
      await expect(agenda(estudiante)).resolves.toEqual(fin);

      await esperar(Math.max(0, fin.getTime() - Date.now()) + 500);
      await modulo.get(ColaRecalculoRepository).encolarCierresVencidos();
      await procesar();

      await expect(cierres(estudiante)).resolves.toEqual([
        {
          id_unidad_temporal: unidades[0],
          tendencia: 'DEFINITIVO',
          adherencia: 'DEFINITIVO',
        },
      ]);
      await expect(agenda(estudiante)).resolves.toEqual(
        total === 2 ? new Date(fin.getTime() + SEMANA_MS) : null,
      );
    },
    60_000,
  );
});
