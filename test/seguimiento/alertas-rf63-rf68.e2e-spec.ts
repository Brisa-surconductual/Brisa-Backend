import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { ActividadChatPort } from '../../src/modules/chat/application/ports/actividad-chat.port';
import { EvaluarInactividadUseCase } from '../../src/modules/seguimiento/application/use-cases/evaluar-inactividad.use-case';
import { ProcesarRecalculoUseCase } from '../../src/modules/seguimiento/application/use-cases/procesar-recalculo.use-case';
import {
  diaColombia,
  moverDia,
} from '../../src/modules/seguimiento/domain/consumo/frecuencia-consumo.calculador';
import { SeguimientoModule } from '../../src/modules/seguimiento/seguimiento.module';

const url = process.env.RF63_TEST_DATABASE_URL;
const conPostgres = url ? describe : describe.skip;
const hoy = diaColombia(new Date());
const instante = (dia: string) => new Date(`${dia}T00:00:00-05:00`);

conPostgres('RF-63 y RF-68 con PostgreSQL', () => {
  let owner: PrismaService;
  let appDb: PrismaService;
  let modulo: TestingModule;
  const admin = randomUUID();
  const estudiante = randomUUID();

  beforeAll(async () => {
    const destino = new URL(url!);
    if (
      destino.hostname !== '127.0.0.1' ||
      !/^\/brisa_rf63_[a-z0-9_]+$/u.test(destino.pathname)
    )
      throw new Error('RF-63 y RF-68 requieren PostgreSQL local desechable.');
    const anterior = process.env.DATABASE_URL;
    try {
      process.env.DATABASE_URL = destino.toString();
      owner = new PrismaService();
      destino.username = 'brisa_app';
      process.env.DATABASE_URL = destino.toString();
      appDb = new PrismaService();
    } finally {
      if (anterior === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = anterior;
    }
    modulo = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot({ global: true }),
        SeguimientoModule,
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(appDb)
      .compile();
    const [consentimiento] = await owner.$queryRaw<
      { id_consentimiento: string }[]
    >`
      INSERT INTO usuario.consentimientos (version_consentimiento, url_contenido, titulo)
      VALUES (${randomUUID().slice(0, 8)}, 'https://example.invalid/consentimiento', 'Consentimiento de prueba')
      RETURNING id_consentimiento`;
    await owner.$executeRaw`
      INSERT INTO usuario.usuarios (id_usuario, correo_electronico, contrasena_hash, rol, estado_registro,
        consentimiento_aceptado, registro_consumo_aceptado, id_consentimiento)
      VALUES (${admin}::uuid, ${`${admin}@example.invalid`}, ${randomUUID()}, 'ADMINISTRATIVO',
        'REGISTRO_COMPLETO', true, true, ${consentimiento.id_consentimiento}::uuid),
        (${estudiante}::uuid, ${`${estudiante}@example.invalid`}, ${randomUUID()}, 'ESTUDIANTE',
        'REGISTRO_COMPLETO', true, true, ${consentimiento.id_consentimiento}::uuid)`;
  }, 45_000);

  afterAll(async () => {
    await modulo?.close();
    await appDb?.$disconnect();
    await owner?.$disconnect();
  });

  function cambiarUmbral(valor: number, anterior: number) {
    return owner.$queryRaw`
      SELECT r_valor FROM seguimiento.fn_actualizar_parametro(
        'CRAVING_ELEVADO', ${String(valor)}::jsonb, ${String(anterior)}::jsonb, ${admin}::uuid
      )`;
  }

  async function detectar(
    origen: 'CHAT' | 'SOS' | 'DIARIO',
    nivel: number | null,
    id = randomUUID(),
  ) {
    const [fila] = await appDb.$queryRaw<{ r_id_alerta: string | null }[]>`
      SELECT r_id_alerta FROM seguimiento.fn_registrar_episodio_craving(
        ${estudiante}::uuid, ${origen}::seguimiento.origen_episodio_enum, ${id}::uuid, ${nivel}::numeric, now()
      )`;
    return fila.r_id_alerta;
  }

  it('aplica el límite estricto, conserva los SOS y descarta reenvíos aunque cambie el umbral', async () => {
    const origenPrevio = randomUUID();
    expect(await detectar('DIARIO', 3, origenPrevio)).toBeNull();
    expect(await detectar('CHAT', 5)).toBeNull();
    const diario = await detectar('DIARIO', 4);
    const sos = await detectar('SOS', null);
    const sosDeseo = await detectar('SOS', 8);
    const noSuperaba = randomUUID();
    await cambiarUmbral(4, 3);
    try {
      expect(await detectar('CHAT', 7, noSuperaba)).toBeNull();
      const sosConUmbralMayor = await detectar('SOS', 2);
      await expect(owner.$queryRaw`
        SELECT nivel::float8, umbral::float8 FROM seguimiento.episodios_craving
        WHERE id_alerta = ${sosConUmbralMayor}::uuid
      `).resolves.toEqual([{ nivel: 1.8, umbral: 4 }]);
    } finally {
      await cambiarUmbral(3, 4);
    }
    expect(await detectar('CHAT', 7, noSuperaba)).toBeNull();
    await cambiarUmbral(2, 3);
    try {
      expect(await detectar('DIARIO', 3, origenPrevio)).toBeNull();
    } finally {
      await cambiarUmbral(3, 2);
    }
    await expect(owner.$queryRaw`
      SELECT origen::text, nivel::float8, umbral::float8 FROM seguimiento.episodios_craving
      WHERE id_alerta = ANY(${[diario, sos, sosDeseo]}::uuid[]) ORDER BY nivel
    `).resolves.toEqual([
      { origen: 'DIARIO', nivel: 4, umbral: 3 },
      { origen: 'SOS', nivel: 4.2, umbral: 3 },
      { origen: 'SOS', nivel: null, umbral: 3 },
    ]);
    await expect(owner.$executeRaw`
      UPDATE seguimiento.episodios_craving SET nivel = 5 WHERE id_alerta = ${diario}::uuid
    `).rejects.toThrow();
  }, 30_000);

  async function prepararPrograma() {
    const cronograma = randomUUID();
    const asignacion = randomUUID();
    const inicio = moverDia(hoy, -10);
    await owner.$transaction([
      owner.$executeRaw`
        INSERT INTO cronograma.cronogramas (id_cronograma, nombre_cronograma, estado, fecha_activacion)
        VALUES (${cronograma}::uuid, 'Programa RF-68 local', 'ACTIVO', ${instante(inicio)})`,
      owner.$executeRaw`
        INSERT INTO cronograma.unidades_temporales (id_cronograma, nombre_unidad, orden_unidad, fecha_inicio, fecha_fin)
        VALUES (${cronograma}::uuid, 'Unidad local', 1, ${inicio}::date, ${moverDia(hoy, 14)}::date)`,
      owner.$executeRaw`
        INSERT INTO cronograma.cronogramas_usuario (id_cronograma_usuario, id_usuario, id_cronograma, fecha_inicio_usuario)
        VALUES (${asignacion}::uuid, ${estudiante}::uuid, ${cronograma}::uuid, ${instante(inicio)})`,
      owner.$executeRaw`
        INSERT INTO cronograma.pausas_administrativas (id_usuario, id_cronograma_usuario, fecha_inicio_pausa,
          fecha_fin_pausa, motivo_pausa, id_usuario_administrativo)
        VALUES (${estudiante}::uuid, ${asignacion}::uuid, ${instante(moverDia(hoy, -8))},
          ${instante(moverDia(hoy, -6))}, 'Pausa administrativa de prueba', ${admin}::uuid)`,
    ]);
  }

  async function consolidarEntrada() {
    const [entrada] = await owner.$queryRaw<{ id_entrada: string }[]>`
      SELECT id_entrada FROM diario.registrar_entrada(${estudiante}::uuid, 'Entrada sintética',
        'NEUTRO'::varchar, NULL::smallint, true)`;
    await owner.$queryRaw`
      SELECT r_resultado FROM diario.entradas e
      CROSS JOIN LATERAL seguimiento.fn_consolidar_entrada_diario(e.id_entrada, e.id_usuario,
        e.codigo_estado, e.version_catalogo_estado, e.nivel_deseo_consumo,
        e.deseo_no_seguro, e.fecha_hora_registro)
      WHERE e.id_entrada = ${entrada.id_entrada}::uuid`;
    await appDb.$queryRaw`
      SELECT r_id_trabajo FROM seguimiento.fn_encolar_recalculo(${estudiante}::uuid, 'NUEVA_ENTRADA_DIARIO', NULL, interval '0')`;
  }

  function episodios() {
    return owner.$queryRaw<
      { id_alerta: string; dias_inactivo: number; estado: string }[]
    >`
      SELECT id_alerta, dias_inactivo, estado_senal::text AS estado FROM seguimiento.inactividad
      WHERE id_usuario = ${estudiante}::uuid ORDER BY fecha_deteccion, id_alerta`;
  }

  it('descuenta pausas, actualiza una ACTIVA, resuelve en RF-56 y crea otro episodio tras una nueva ausencia', async () => {
    await prepararPrograma();
    const alarma = modulo.get(EvaluarInactividadUseCase);
    await alarma.ejecutarEvaluacionDiaria(instante(moverDia(hoy, -2)));
    expect(await episodios()).toEqual([]);
    await alarma.ejecutarEvaluacionDiaria(instante(moverDia(hoy, -1)));
    const [primera] = await episodios();
    expect(primera).toMatchObject({ dias_inactivo: 7, estado: 'ACTIVA' });
    await Promise.all([
      alarma.ejecutarEvaluacionDiaria(instante(hoy)),
      alarma.ejecutarEvaluacionDiaria(instante(hoy)),
    ]);
    expect(await episodios()).toEqual([{ ...primera, dias_inactivo: 8 }]);

    await consolidarEntrada();
    await owner.$executeRaw`
      UPDATE seguimiento.cola_recalculo SET disponible_desde = now()
      WHERE id_usuario = ${estudiante}::uuid AND estado = 'PENDIENTE'`;
    await expect(
      modulo.get(ProcesarRecalculoUseCase).procesarSiguiente(),
    ).resolves.toBe(true);
    expect(await episodios()).toEqual([
      { ...primera, dias_inactivo: 8, estado: 'RESUELTA' },
    ]);

    await alarma.ejecutarEvaluacionDiaria(instante(moverDia(hoy, 7)));
    const filas = await episodios();
    expect(filas).toHaveLength(2);
    const segunda = filas.find((x) => x.estado === 'ACTIVA');
    expect(segunda).toMatchObject({ dias_inactivo: 7 });
    expect(segunda?.id_alerta).not.toBe(primera.id_alerta);
    await expect(owner.$executeRaw`
      UPDATE seguimiento.inactividad SET estado_senal = 'ACTIVA', fecha_resolucion = NULL
      WHERE id_alerta = ${primera.id_alerta}::uuid
    `).rejects.toThrow();
    await expect(owner.$queryRaw`
      SELECT dato->>'accion' AS accion FROM seguimiento.bitacora_recalculo
      CROSS JOIN LATERAL jsonb_array_elements(indicadores_procesados) dato
      WHERE id_usuario = ${estudiante}::uuid AND tipo_proceso = 'DETECCION_ALERTA'
        AND dato->>'indicador' = 'INACTIVIDAD' ORDER BY id_bitacora
    `).resolves.toEqual([
      { accion: 'CREACION' },
      { accion: 'ACTUALIZACION' },
      { accion: 'RESOLUCION' },
      { accion: 'CREACION' },
    ]);
  }, 40_000);

  it('usa sesiones de Chat abiertas para detectar actividad durante el barrido', async () => {
    const flujo = randomUUID();
    const nodo = randomUUID();
    const sesion = randomUUID();
    const apertura = instante(moverDia(hoy, -2));
    await owner.$transaction([
      owner.$executeRaw`
        INSERT INTO chat.flujo_conversacion (id_flujo, nombre, modalidad, version, creado_por)
        VALUES (${flujo}::uuid, 'RF-68 sesión abierta', 'GRUPAL', 1, ${admin}::uuid)`,
      owner.$executeRaw`
        INSERT INTO chat.tipo_nodo (nombre) VALUES ('PREGUNTA') ON CONFLICT (nombre) DO NOTHING`,
      owner.$executeRaw`
        INSERT INTO chat.nodos (id_nodo, id_flujo, id_tipo_nodo, contenido, creado_por)
        SELECT ${nodo}::uuid, ${flujo}::uuid, id_tipo_nodo, '{"texto":"Prueba local"}', ${admin}::uuid
        FROM chat.tipo_nodo WHERE nombre = 'PREGUNTA'`,
      owner.$executeRaw`
        INSERT INTO chat.sesiones (id_sesion, id_usuario, id_flujo_conversacional, version_arbol_utilizada,
          modalidad_activa, id_nodo_actual, fecha_inicio, fecha_ultima_interaccion)
        VALUES (${sesion}::uuid, ${estudiante}::uuid, ${flujo}::uuid, 1, 'GRUPAL', ${nodo}::uuid, ${apertura}, ${apertura})`,
      owner.$executeRaw`INSERT INTO chat.estado_sesiones (id_sesion) VALUES (${sesion}::uuid)`,
    ]);
    await expect(
      modulo.get(ActividadChatPort).ultimaInteraccion(estudiante, new Date()),
    ).resolves.toEqual(apertura);
    await expect(owner.$queryRaw`
      SELECT id_sesion FROM seguimiento.sesiones_chat WHERE id_sesion = ${sesion}::uuid
    `).resolves.toEqual([]);
  }, 20_000);
});
