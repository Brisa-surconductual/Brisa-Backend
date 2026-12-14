import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { EVENTO_SESION_FINALIZADA } from '../../src/modules/chat/application/ports/evento-sesion-finalizada';
import { EVENTO_SOS_ACTIVADO } from '../../src/modules/chat/application/ports/evento-sos-activado';
import { EVENTO_VARIABLE_REGISTRADA } from '../../src/modules/chat/application/ports/evento-variable-registrada';
import { PerfilClinicoVigentePort } from '../../src/modules/chat/application/ports/perfil-clinico-vigente.port';
import { VariablesEtiquetadasPort } from '../../src/modules/chat/application/ports/variables-etiquetadas.port';
import { VariablesEtiquetadasService } from '../../src/modules/chat/application/services/variables-etiquetadas.service';
import { PrismaEventosSeguimientoRepository } from '../../src/modules/chat/infrastructure/persistence/prisma-eventos-seguimiento.repository';
import { PrismaVariablesEtiquetadasRepository } from '../../src/modules/chat/infrastructure/persistence/prisma-variables-etiquetadas.repository';
import type { UnidadesTemporalesChatPort } from '../../src/modules/cronograma/application/ports/unidades-temporales-chat.port';
import { ConsolidacionChatPort } from '../../src/modules/seguimiento/application/ports/consolidacion-chat.port';
import { BarridoSesionesChatUseCase } from '../../src/modules/seguimiento/application/use-cases/barrido-sesiones-chat.use-case';
import { ConsolidarSesionChatUseCase } from '../../src/modules/seguimiento/application/use-cases/consolidar-sesion-chat.use-case';
import { SesionFinalizadaListener } from '../../src/modules/seguimiento/infrastructure/messaging/sesion-finalizada.listener';
import { SosActivadoListener } from '../../src/modules/seguimiento/infrastructure/messaging/sos-activado.listener';
import { VariableRegistradaListener } from '../../src/modules/seguimiento/infrastructure/messaging/variable-registrada.listener';
import { PrismaConsumoRepository } from '../../src/modules/seguimiento/infrastructure/persistence/prisma-consumo.repository';
import { PrismaConsolidacionChatRepository } from '../../src/modules/seguimiento/infrastructure/persistence/prisma-consolidacion-chat.repository';

const url = process.env.RF53_TEST_DATABASE_URL;
const conPostgres = url ? describe : describe.skip;
const inicio = new Date('2026-12-01T19:00:00Z');
const ultima = new Date('2026-12-02T04:30:00Z');
const cierre = new Date('2026-12-05T20:00:00Z');

jest.setTimeout(45_000);

conPostgres('RF-53 / RF-55 con PostgreSQL', () => {
  let owner: PrismaService;
  let prisma: PrismaService;
  let modulo: TestingModule;
  let eventos: EventEmitter2;
  let outbox: PrismaEventosSeguimientoRepository;
  let consolidador: ConsolidarSesionChatUseCase;
  let barrido: BarridoSesionesChatUseCase;
  const admin = randomUUID();
  const flujos = { GRUPAL: randomUUID(), SOS: randomUUID() };
  const nodos = { GRUPAL: randomUUID(), SOS: randomUUID() };

  beforeAll(async () => {
    const local = new URL(url!);
    if (
      local.hostname !== '127.0.0.1' ||
      !/^\/brisa_rf53_[a-z0-9_]+$/u.test(local.pathname)
    )
      throw new Error('RF-53 requiere una base local desechable brisa_rf53_*.');
    const previa = process.env.DATABASE_URL;
    try {
      process.env.DATABASE_URL = local.toString();
      owner = new PrismaService();
      local.username = 'dev_backend';
      process.env.DATABASE_URL = local.toString();
      prisma = new PrismaService();
    } finally {
      if (previa === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previa;
    }
    await owner.$connect();
    await prisma.$connect();
    await crearUsuario(admin, 'ADMINISTRATIVO');
    await owner.$executeRaw`INSERT INTO chat.tipo_nodo (nombre) VALUES ('MENSAJE') ON CONFLICT (nombre) DO NOTHING`;
    for (const modalidad of ['GRUPAL', 'SOS'] as const) {
      await owner.$executeRaw`
        INSERT INTO chat.flujo_conversacion (id_flujo, nombre, modalidad, version, creado_por)
        VALUES (${flujos[modalidad]}::uuid, 'RF-53 fixture', ${modalidad}::chat.modalidad_enum, 1, ${admin}::uuid)`;
      await owner.$executeRaw`
        INSERT INTO chat.nodos (id_nodo, id_flujo, id_tipo_nodo, contenido, creado_por, es_nodo_inicial, orden)
        SELECT ${nodos[modalidad]}::uuid, ${flujos[modalidad]}::uuid, id_tipo_nodo, '{"texto":"Hola"}'::jsonb, ${admin}::uuid, true, 1
        FROM chat.tipo_nodo WHERE nombre = 'MENSAJE'`;
    }

    const cronograma = {
      aperturaDia: () => Promise.resolve(null),
    } as unknown as UnidadesTemporalesChatPort;
    const variables = new VariablesEtiquetadasService(
      new PrismaVariablesEtiquetadasRepository(prisma, cronograma),
    );
    modulo = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      providers: [
        { provide: PrismaService, useValue: prisma },
        {
          provide: ConsolidacionChatPort,
          useClass: PrismaConsolidacionChatRepository,
        },
        { provide: VariablesEtiquetadasPort, useValue: variables },
        { provide: PerfilClinicoVigentePort, useValue: {} },
        ConsolidarSesionChatUseCase,
        BarridoSesionesChatUseCase,
        SesionFinalizadaListener,
        SosActivadoListener,
        VariableRegistradaListener,
      ],
    }).compile();
    await modulo.init();
    eventos = modulo.get(EventEmitter2);
    consolidador = modulo.get(ConsolidarSesionChatUseCase);
    barrido = modulo.get(BarridoSesionesChatUseCase);
    outbox = new PrismaEventosSeguimientoRepository(prisma);
  }, 40_000);

  afterAll(async () => {
    await modulo?.close();
    await prisma?.$disconnect();
    await owner?.$disconnect();
  });

  async function crearUsuario(id: string, rol = 'ESTUDIANTE') {
    await owner.$executeRaw`
      INSERT INTO usuario.usuarios (id_usuario, correo_electronico, contrasena_hash, rol)
      VALUES (${id}::uuid, ${id + '@example.invalid'}, 'fixture-rf53', ${rol}::usuario.rol_enum)`;
  }

  async function crearSesion(
    estado = 'ACTIVA',
    modalidad: 'GRUPAL' | 'SOS' = 'GRUPAL',
  ) {
    const id_usuario = randomUUID();
    const id_sesion = randomUUID();
    await crearUsuario(id_usuario);
    await owner.$executeRaw`
      INSERT INTO chat.sesiones (id_sesion, id_usuario, id_flujo_conversacional, version_arbol_utilizada,
        modalidad_activa, id_nodo_actual, fecha_inicio, fecha_ultima_interaccion)
      VALUES (${id_sesion}::uuid, ${id_usuario}::uuid, ${flujos[modalidad]}::uuid, 1,
        ${modalidad}::chat.modalidad_enum, ${nodos[modalidad]}::uuid, ${inicio}, ${ultima})`;
    await owner.$executeRaw`
      INSERT INTO chat.estado_sesiones (id_sesion, estado_actual, fecha_completada)
      VALUES (${id_sesion}::uuid, ${estado}::chat.estado_sesion_enum, ${estado === 'COMPLETADA' ? cierre : null}::timestamptz)`;
    return { id_usuario, id_sesion, modalidad };
  }

  async function etiquetar(
    sesion: Awaited<ReturnType<typeof crearSesion>>,
    secuencia: number,
    codigo: string,
    valor: number,
    dispositivo = ultima,
    servidor = ultima,
  ) {
    const id = randomUUID();
    const nodo = nodos[sesion.modalidad];
    await owner.$executeRaw`
      INSERT INTO chat.interacciones (id_interaccion, id_sesion, id_nodo, secuencia, timestamp_interaccion, fecha_creacion)
      VALUES (${id}::uuid, ${sesion.id_sesion}::uuid, ${nodo}::uuid, ${secuencia}, ${dispositivo}, ${servidor})`;
    await owner.$executeRaw`
      INSERT INTO chat.variables_etiquetadas (id_interaccion, id_sesion, id_usuario, id_nodo, id_variable,
        codigo_variable, valor, elementos, modalidad, estado_etiquetado, version_taxonomia, secuencia, timestamp_interaccion)
      SELECT ${id}::uuid, ${sesion.id_sesion}::uuid, ${sesion.id_usuario}::uuid, ${nodo}::uuid, id_variable,
        codigo, ${JSON.stringify(valor)}::jsonb, ${JSON.stringify([{ valor, etiqueta: null }])}::jsonb,
        ${sesion.modalidad}::chat.modalidad_enum, 'PENDIENTE_PERFIL', '1.0', ${secuencia}, ${dispositivo}
      FROM chat.taxonomia_variables WHERE codigo = ${codigo}`;
    return id;
  }

  function eventoCierre(sesion: Awaited<ReturnType<typeof crearSesion>>) {
    return {
      ...sesion,
      id_evento: randomUUID(),
      timestamp: cierre.toISOString(),
      version: '1.0',
      tipo: 'CHAT_SESION_FINALIZADA',
      origen_evento: 'CIERRE_SESION',
      tipo_dependencia: null,
      tipo_craving: null,
    };
  }

  // El backend se conecta como brisa_app (docs/SDD.md).
  it('brisa_app tiene en seguimiento los mismos permisos que dev_backend', async () => {
    const faltantes = await owner.$queryRaw<{ objeto: string }[]>`
      WITH permisos AS (
        SELECT 'esquema ' || n.nspname AS objeto, a.privilege_type AS permiso, a.grantee
        FROM pg_namespace n, aclexplode(n.nspacl) a
        WHERE n.nspname = 'seguimiento'
        UNION ALL
        SELECT c.relname, a.privilege_type, a.grantee
        FROM pg_class c, aclexplode(c.relacl) a
        WHERE c.relnamespace = 'seguimiento'::regnamespace
        UNION ALL
        SELECT c.relname || '.' || t.attname, a.privilege_type, a.grantee
        FROM pg_class c JOIN pg_attribute t ON t.attrelid = c.oid,
          aclexplode(t.attacl) a
        WHERE c.relnamespace = 'seguimiento'::regnamespace
        UNION ALL
        SELECT p.oid::regprocedure::text, a.privilege_type, a.grantee
        FROM pg_proc p, aclexplode(p.proacl) a
        WHERE p.pronamespace = 'seguimiento'::regnamespace
      )
      SELECT objeto || ' ' || permiso AS objeto FROM permisos
      WHERE grantee = 'dev_backend'::regrole
      EXCEPT
      SELECT objeto || ' ' || permiso FROM permisos
      WHERE grantee = 'brisa_app'::regrole`;

    expect(faltantes).toEqual([]);
  });

  async function senales(idSesion: string) {
    return owner.$queryRaw<
      { id_evento: string; tipo_evento: string; estado: string }[]
    >`
      SELECT id_evento, tipo_evento::text, estado::text FROM chat.eventos_seguimiento
      WHERE id_sesion = ${idSesion}::uuid AND origen_evento::text = 'RESPUESTA'`;
  }

  /** Entrega a M-05 la señal de respuesta pendiente de la sesión. */
  async function entregarRespuesta(idSesion: string) {
    await owner.$executeRaw`
      UPDATE chat.eventos_seguimiento SET proximo_envio_en = now()
      WHERE id_sesion = ${idSesion}::uuid`;
    const evento = (await outbox.reservarPendientes(100)).find(
      (e) => e.tipo === 'CHAT_VARIABLE_REGISTRADA' && e.id_sesion === idSesion,
    );
    expect(evento).toBeDefined();
    await eventos.emitAsync(EVENTO_VARIABLE_REGISTRADA, evento);
    return evento!;
  }

  function registro(idSesion: string) {
    return owner.$queryRaw<
      { estado_cierre: string; total_variables: number }[]
    >`
      SELECT estado_cierre::text, total_variables FROM seguimiento.sesiones_chat
      WHERE id_sesion = ${idSesion}::uuid`;
  }

  it('cada respuesta que es dato deja una sola señal pendiente por sesión y la rearma', async () => {
    const sesion = await crearSesion();
    await etiquetar(sesion, 1, 'FRECUENCIA_VAPEO', 6);
    const [primera] = await senales(sesion.id_sesion);
    expect(primera).toMatchObject({
      tipo_evento: 'CHAT_VARIABLE_REGISTRADA',
      estado: 'ENCOLADO',
    });

    await outbox.marcarEntregado(primera.id_evento);
    await etiquetar(sesion, 2, 'NIVEL_CRAVING', 8);
    const filas = await senales(sesion.id_sesion);
    expect(filas).toHaveLength(1);
    expect(filas[0].estado).toBe('ENCOLADO');
    expect(filas[0].id_evento).not.toBe(primera.id_evento);
  });

  it('guarda cada respuesta mientras la sesión sigue abierta y la completa sin duplicar', async () => {
    const sesion = await crearSesion();
    await etiquetar(sesion, 1, 'FRECUENCIA_VAPEO', 6);
    await entregarRespuesta(sesion.id_sesion);
    await expect(registro(sesion.id_sesion)).resolves.toEqual([
      { estado_cierre: 'EN_CURSO', total_variables: 1 },
    ]);

    await etiquetar(sesion, 2, 'NIVEL_CRAVING', 8);
    const ultimaSenal = await entregarRespuesta(sesion.id_sesion);
    await expect(registro(sesion.id_sesion)).resolves.toEqual([
      { estado_cierre: 'EN_CURSO', total_variables: 2 },
    ]);
    await expect(owner.$queryRaw`
      SELECT nivel::float8 FROM seguimiento.episodios_craving
      WHERE id_registro_origen = ${sesion.id_sesion}::uuid
    `).resolves.toEqual([{ nivel: 4.2 }]);

    await owner.$executeRaw`
      UPDATE chat.estado_sesiones SET estado_actual = 'COMPLETADA', fecha_completada = ${cierre}
      WHERE id_sesion = ${sesion.id_sesion}::uuid`;
    await eventos.emitAsync(EVENTO_SESION_FINALIZADA, eventoCierre(sesion));
    await eventos.emitAsync(EVENTO_VARIABLE_REGISTRADA, ultimaSenal);
    await expect(registro(sesion.id_sesion)).resolves.toEqual([
      { estado_cierre: 'COMPLETADA', total_variables: 2 },
    ]);
  });

  it('una sesión en curso sin actividad pasa a abandonada y su respuesta cuenta en la frecuencia', async () => {
    const sesion = await crearSesion();
    await etiquetar(sesion, 1, 'FRECUENCIA_VAPEO', 6);
    await entregarRespuesta(sesion.id_sesion);

    await barrido.execute(new Date('2026-12-10T12:00:00Z'));

    await expect(registro(sesion.id_sesion)).resolves.toEqual([
      { estado_cierre: 'ABANDONADA', total_variables: 1 },
    ]);
    const valores: number[] = [];
    const consumo = new PrismaConsumoRepository(prisma);
    await owner.$executeRaw`DELETE FROM seguimiento.recalculos_consumo WHERE id_usuario <> ${sesion.id_usuario}::uuid`;
    await owner.$executeRaw`UPDATE seguimiento.recalculos_consumo SET disponible_desde = now()`;
    await consumo.procesarSiguiente((_id, reportes) => {
      valores.push(...reportes.map((reporte) => reporte.valor));
      return Promise.reject(new Error('solo se inspeccionan los reportes'));
    });
    expect(valores).toEqual([6]);
  });

  it('consolida una vez ante reenvíos concurrentes y conserva las fechas e identidades correctas', async () => {
    const sesion = await crearSesion('COMPLETADA');
    const craving = await etiquetar(sesion, 1, 'NIVEL_CRAVING', 8);
    const frecuencia = await etiquetar(
      sesion,
      2,
      'FRECUENCIA_VAPEO',
      51,
      new Date('2026-12-04T18:00:00Z'),
    );
    const evento = eventoCierre(sesion);
    await Promise.all([
      eventos.emitAsync(EVENTO_SESION_FINALIZADA, evento),
      eventos.emitAsync(EVENTO_SESION_FINALIZADA, evento),
    ]);

    await expect(owner.$queryRaw`
      SELECT estado_cierre::text, total_variables, estado_unidad::text FROM seguimiento.sesiones_chat WHERE id_sesion = ${sesion.id_sesion}::uuid
    `).resolves.toEqual([
      {
        estado_cierre: 'COMPLETADA',
        total_variables: 2,
        estado_unidad: 'SIN_CRONOGRAMA',
      },
    ]);
    await expect(owner.$queryRaw`
      SELECT id_interaccion, valor_numerico::float8 AS bruto, valor_normalizado::float8 AS normalizado,
        fecha_dia_local::text AS dia, fecha_corregida, fuera_de_rango
      FROM seguimiento.variables_sesion WHERE id_sesion = ${sesion.id_sesion}::uuid ORDER BY codigo_variable
    `).resolves.toEqual([
      {
        id_interaccion: frecuencia,
        bruto: 51,
        normalizado: null,
        dia: '2026-12-01',
        fecha_corregida: true,
        fuera_de_rango: true,
      },
      {
        id_interaccion: craving,
        bruto: 8,
        normalizado: 4.2,
        dia: '2026-12-01',
        fecha_corregida: false,
        fuera_de_rango: false,
      },
    ]);
    await expect(owner.$queryRaw`
      SELECT origen::text, nivel::float8 FROM seguimiento.episodios_craving WHERE id_registro_origen = ${sesion.id_sesion}::uuid
    `).resolves.toEqual([{ origen: 'CHAT', nivel: 4.2 }]);
    await expect(owner.$queryRaw`
      SELECT fuentes::text[] FROM seguimiento.cola_recalculo WHERE id_usuario = ${sesion.id_usuario}::uuid
    `).resolves.toEqual([{ fuentes: ['NUEVA_SESION_CHAT'] }]);
    await expect(owner.$queryRaw`
      SELECT detalle_consolidacion FROM seguimiento.bitacora_recalculo WHERE id_evento_origen = ${evento.id_evento}::uuid
    `).resolves.toEqual([
      {
        detalle_consolidacion: expect.objectContaining({
          resultado: 'EXITOSA',
          variables_nuevas: 2,
        }) as unknown,
      },
    ]);
  });

  it('el barrido consolida una sesión abandonada y el cierre posterior agrega solo variables nuevas', async () => {
    const sesion = await crearSesion();
    await etiquetar(sesion, 1, 'FRECUENCIA_VAPEO', 2);
    await barrido.execute(cierre);
    const resumen = () => owner.$queryRaw`
      SELECT estado_cierre::text, total_variables FROM seguimiento.sesiones_chat WHERE id_sesion = ${sesion.id_sesion}::uuid`;
    await expect(resumen()).resolves.toEqual([
      { estado_cierre: 'ABANDONADA', total_variables: 1 },
    ]);
    await etiquetar(sesion, 2, 'NIVEL_CRAVING', 7, cierre, cierre);
    await owner.$executeRaw`
      UPDATE chat.estado_sesiones SET estado_actual = 'COMPLETADA', fecha_completada = ${cierre}
      WHERE id_sesion = ${sesion.id_sesion}::uuid`;
    await eventos.emitAsync(EVENTO_SESION_FINALIZADA, eventoCierre(sesion));
    await expect(resumen()).resolves.toEqual([
      { estado_cierre: 'COMPLETADA', total_variables: 2 },
    ]);
  });

  it.each([
    { nivel: 8, legado: false },
    { nivel: null, legado: false },
    { nivel: 8, legado: true },
  ])(
    'recupera el nivel del SOS desde el outbox ($nivel, legado $legado)',
    async ({ nivel, legado }) => {
      const sesion = await crearSesion('COMPLETADA', 'SOS');
      const intervencion = randomUUID();
      await owner.$executeRaw`
      INSERT INTO chat.intervenciones_sos (id_intervencion, id_usuario, id_sesion_sos, estado_sesion_anterior)
      VALUES (${intervencion}::uuid, ${sesion.id_usuario}::uuid, ${sesion.id_sesion}::uuid, 'NINGUNA')`;
      if (nivel !== null) await etiquetar(sesion, 1, 'NIVEL_CRAVING', nivel);
      expect(await outbox.reservarPendientes(100)).not.toContainEqual(
        expect.objectContaining({ id_intervencion: intervencion }),
      );
      await prisma.$queryRaw`SELECT chat.fn_cerrar_intervencion_sos(${intervencion}::uuid, 'COMPLETA')`;
      if (legado) {
        await owner.$executeRaw`
          UPDATE chat.intervenciones_sos SET nivel_craving_reportado = NULL, nivel_craving = 5
          WHERE id_intervencion = ${intervencion}::uuid`;
      }
      const evento = (await outbox.reservarPendientes(100)).find(
        (e) =>
          e.tipo === 'CHAT_SOS_ACTIVADO' && e.id_intervencion === intervencion,
      );
      expect(evento).toMatchObject({
        version: '1.1',
        id_sesion_sos: sesion.id_sesion,
        nivel_craving_reportado: nivel,
      });
      await eventos.emitAsync(EVENTO_SOS_ACTIVADO, evento);
      await expect(owner.$queryRaw`
      SELECT origen::text, nivel::float8, nivel_original::float8
      FROM seguimiento.episodios_craving WHERE id_registro_origen = ${sesion.id_sesion}::uuid
    `).resolves.toEqual([
        {
          origen: 'SOS',
          nivel: nivel === null ? 3 : 4.2,
          nivel_original: nivel,
        },
      ]);
      await expect(owner.$queryRaw`
      SELECT fuentes::text[] FROM seguimiento.cola_recalculo WHERE id_usuario = ${sesion.id_usuario}::uuid
    `).resolves.toEqual([{ fuentes: ['SOS_ACTIVADO'] }]);
    },
  );

  it('revierte la sesión y todas sus variables si una de ellas falla y conserva el pendiente', async () => {
    const sesion = await crearSesion('COMPLETADA');
    await etiquetar(sesion, 1, 'FRECUENCIA_VAPEO', 2);
    await etiquetar(sesion, 2, 'NIVEL_CRAVING', 11);
    const solicitud = {
      ...eventoCierre(sesion),
      origen: 'CIERRE_SESION' as const,
    };
    await expect(consolidador.execute(solicitud)).resolves.toMatchObject({
      resultado: 'FALLIDA',
    });
    await expect(
      owner.$queryRaw`SELECT id_sesion FROM seguimiento.sesiones_chat WHERE id_sesion = ${sesion.id_sesion}::uuid`,
    ).resolves.toEqual([]);
    await expect(
      owner.$queryRaw`SELECT id_interaccion FROM seguimiento.variables_sesion WHERE id_sesion = ${sesion.id_sesion}::uuid`,
    ).resolves.toEqual([]);
    await expect(
      owner.$queryRaw`SELECT id_sesion FROM seguimiento.consolidaciones_chat_pendientes WHERE id_sesion = ${sesion.id_sesion}::uuid`,
    ).resolves.toEqual([{ id_sesion: sesion.id_sesion }]);
  });

  it('usa la unidad del flujo en la sesión y la unidad efectiva de la fecha en sus variables', async () => {
    const sesion = await crearSesion('COMPLETADA');
    const cronograma = randomUUID();
    const unidadFlujo = randomUUID();
    const unidadFecha = randomUUID();
    await owner.$transaction([
      owner.$executeRaw`
        INSERT INTO cronograma.cronogramas (id_cronograma, nombre_cronograma, estado, fecha_activacion)
        VALUES (${cronograma}::uuid, 'RF-55 local', 'ACTIVO', ${inicio})`,
      owner.$executeRaw`
        INSERT INTO cronograma.unidades_temporales (id_unidad_temporal, id_cronograma, nombre_unidad, orden_unidad, fecha_inicio, fecha_fin)
        VALUES (${unidadFlujo}::uuid, ${cronograma}::uuid, 'Desde el flujo', 1, '2026-12-01', '2026-12-02'),
               (${unidadFecha}::uuid, ${cronograma}::uuid, 'Desde la fecha', 2, '2026-12-03', '2026-12-06')`,
      owner.$executeRaw`
        INSERT INTO cronograma.cronogramas_usuario (id_usuario, id_cronograma, fecha_inicio_usuario)
        VALUES (${sesion.id_usuario}::uuid, ${cronograma}::uuid, ${inicio})`,
      owner.$executeRaw`
        UPDATE chat.flujo_conversacion SET id_unidad_temporal = ${unidadFlujo}::uuid
        WHERE id_flujo = ${flujos.GRUPAL}::uuid`,
      owner.$executeRaw`
        UPDATE chat.sesiones SET fecha_inicio = ${cierre}, fecha_ultima_interaccion = ${cierre}
        WHERE id_sesion = ${sesion.id_sesion}::uuid`,
    ]);
    await etiquetar(sesion, 1, 'FRECUENCIA_VAPEO', 2, cierre, cierre);
    await eventos.emitAsync(EVENTO_SESION_FINALIZADA, eventoCierre(sesion));
    await expect(owner.$queryRaw`
      SELECT s.id_unidad_temporal AS sesion, v.id_unidad_temporal AS variable
      FROM seguimiento.sesiones_chat s JOIN seguimiento.variables_sesion v USING (id_sesion)
      WHERE id_sesion = ${sesion.id_sesion}::uuid
    `).resolves.toEqual([{ sesion: unidadFlujo, variable: unidadFecha }]);

    const provisional = await crearSesion('COMPLETADA');
    await owner.$transaction([
      owner.$executeRaw`
        INSERT INTO cronograma.cronogramas_usuario (id_usuario, id_cronograma, fecha_inicio_usuario)
        VALUES (${provisional.id_usuario}::uuid, ${cronograma}::uuid, ${inicio})`,
      owner.$executeRaw`
        INSERT INTO seguimiento.sesiones_chat (id_sesion, id_usuario, tipo_sesion, estado_cierre, origen,
          modalidad, fecha_inicio, fecha_fin, estado_unidad, id_unidad_flujo)
        VALUES (${provisional.id_sesion}::uuid, ${provisional.id_usuario}::uuid, 'REGULAR', 'COMPLETADA',
          'CIERRE_SESION', 'GRUPAL', ${cierre}, ${cierre}, 'PROVISIONAL', ${unidadFlujo}::uuid)`,
    ]);
    await modulo.get(ConsolidacionChatPort).retroetiquetarProvisionales();
    await expect(owner.$queryRaw`
      SELECT id_unidad_temporal, estado_unidad::text FROM seguimiento.sesiones_chat
      WHERE id_sesion = ${provisional.id_sesion}::uuid
    `).resolves.toEqual([
      { id_unidad_temporal: unidadFlujo, estado_unidad: 'ASIGNADA' },
    ]);
  });
});
