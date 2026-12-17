import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import type { ProcesarRespuestaDtoRequest } from '../../src/modules/chat/application/dto/procesar-respuesta.dto-request';
import type { EventoSosActivado } from '../../src/modules/chat/application/ports/evento-sos-activado';
import type { PerfilClinicoVigentePort } from '../../src/modules/chat/application/ports/perfil-clinico-vigente.port';
import { CrearFlujoSinPerfilService } from '../../src/modules/chat/application/services/crear-flujo-sin-perfil.service';
import { UnidadFlujoService } from '../../src/modules/chat/application/services/unidad-flujo.service';
import { VariableNodoService } from '../../src/modules/chat/application/services/variable-nodo.service';
import { ActualizarNodoConversacionalUseCase } from '../../src/modules/chat/application/use-cases/arbol-conversacional/actualizar-nodo-conversacional.use-case';
import { CrearFlujoSosUseCase } from '../../src/modules/chat/application/use-cases/arbol-conversacional/crear-flujo-sos.use-case';
import { CrearNodoConversacionalUseCase } from '../../src/modules/chat/application/use-cases/arbol-conversacional/crear-nodo-conversacional.use-case';
import { CrearTransicionConversacionalUseCase } from '../../src/modules/chat/application/use-cases/arbol-conversacional/crear-transicion-conversacional.use-case';
import { PublicarFlujoUseCase } from '../../src/modules/chat/application/use-cases/arbol-conversacional/publicar-flujo.use-case';
import { EstadoConversacionalService } from '../../src/modules/chat/application/services/estado-conversacional.service';
import { HabilitacionNodoService } from '../../src/modules/chat/application/services/habilitacion-nodo.service';
import { PrepararEntradaNodoActualService } from '../../src/modules/chat/application/services/preparar-entrada-nodo-actual.service';
import { PresentarBloquesNodoActualService } from '../../src/modules/chat/application/services/presentar-bloques-nodo-actual.service';
import { PresentarNodoActualService } from '../../src/modules/chat/application/services/presentar-nodo-actual.service';
import { ProcesarRespuestaUseCase } from '../../src/modules/chat/application/use-cases/sesion/procesar-respuesta.use-case';
import { ActivarSosUseCase } from '../../src/modules/chat/application/use-cases/sos/activar-sos.use-case';
import { FinalizarIntervencionSosUseCase } from '../../src/modules/chat/application/use-cases/sos/finalizar-intervencion-sos.use-case';
import { MotivoFinalizacionSos } from '../../src/modules/chat/domain/enums/intervencion-sos.enum';
import {
  IntervencionSosEnCursoException,
  IntervencionSosFinalizadaException,
  TiempoSosAgotadoException,
} from '../../src/modules/chat/domain/exceptions';
import { NodoConversacional } from '../../src/modules/chat/domain/entities/flujo/nodo-conversacional.entity';
import { FlujoConversacional } from '../../src/modules/chat/domain/entities/flujo/flujo-conversacional.entity';
import { ModalidadConversacional } from '../../src/modules/chat/domain/enums/modalidad-conversacional-enum';
import type { HabilitacionNodoChatRepository } from '../../src/modules/chat/domain/repositories/habilitacion-nodo-chat.repository';
import { PrismaArbolConversacionalRepository } from '../../src/modules/chat/infrastructure/persistence/prisma-arbol-conversacional.repository';
import { PrismaEventosSeguimientoRepository } from '../../src/modules/chat/infrastructure/persistence/prisma-eventos-seguimiento.repository';
import { PrismaIntervencionSosRepository } from '../../src/modules/chat/infrastructure/persistence/prisma-intervencion-sos.repository';
import { PrismaTaxonomiaVariablesRepository } from '../../src/modules/chat/infrastructure/persistence/prisma-taxonomia-variables.repository';
import { PrismaContextoRespuestaRepository } from '../../src/modules/chat/infrastructure/persistence/prisma-contexto-respuesta.repository';
import { PrismaProcesarRespuestaRepository } from '../../src/modules/chat/infrastructure/persistence/prisma-procesar-respuesta.repository';
import { PrismaSesionConversacionalRepository } from '../../src/modules/chat/infrastructure/persistence/prisma-sesion-conversacional.repository';
import { FormatoRespuestaAdapter } from '../../src/modules/chat/infrastructure/validation/formato-respuesta.adapter';

/**
 * RF-43 contra PostgreSQL real. Requiere:
 * - una base local desechable `brisa_rf43_*` con todas las migraciones;
 * - el cliente de Prisma regenerado desde esa base (incluye `SOS`).
 * RF43_TEST_DATABASE_URL=postgresql://postgres@localhost:55432/brisa_rf43_test
 */
const urlBd = process.env.RF43_TEST_DATABASE_URL;
const conPostgres = urlBd ? describe : describe.skip;

jest.setTimeout(45_000);

conPostgres('RF-43 protocolo SOS (PostgreSQL)', () => {
  let prisma: PrismaService;
  let activar: ActivarSosUseCase;
  let finalizar: FinalizarIntervencionSosUseCase;
  let responder: ProcesarRespuestaUseCase;
  let sesiones: PrismaSesionConversacionalRepository;
  let sos: PrismaIntervencionSosRepository;
  let eventos: PrismaEventosSeguimientoRepository;
  const admin = randomUUID();
  const sosInicial = randomUUID();
  const inicioTcc = randomUUID();
  const sosFinal = randomUUID();
  const flujoTerapia = randomUUID();
  const terapiaInicial = randomUUID();

  beforeAll(async () => {
    const url = new URL(urlBd ?? '');
    if (
      !['127.0.0.1', 'localhost'].includes(url.hostname) ||
      !/^\/brisa_rf43_[a-z0-9_]+$/.test(url.pathname)
    )
      throw new Error('RF-43 requiere una base local desechable brisa_rf43_*.');
    const anterior = process.env.DATABASE_URL;
    process.env.DATABASE_URL = url.toString();
    try {
      prisma = new PrismaService();
    } finally {
      if (anterior === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = anterior;
    }
    await prisma.$connect();

    const contexto = new PrismaContextoRespuestaRepository(prisma);
    const habilitacion = new HabilitacionNodoService(
      {} as HabilitacionNodoChatRepository,
    );
    const presentar = new PresentarNodoActualService(
      {
        esTerminal: (idNodo, idFlujo) => contexto.esTerminal(idNodo, idFlujo),
        consultarRecursos: () => Promise.resolve([]),
      },
      new PresentarBloquesNodoActualService({
        lectura: () => Promise.reject(new Error('El fixture usa texto')),
      }),
      new PrepararEntradaNodoActualService(),
      habilitacion,
    );
    const perfil = {
      obtener: () => Promise.resolve({ tipo_craving: 'POSITIVO' }),
    } as unknown as PerfilClinicoVigentePort;

    sos = new PrismaIntervencionSosRepository(prisma);
    sesiones = new PrismaSesionConversacionalRepository(prisma);
    eventos = new PrismaEventosSeguimientoRepository(prisma);
    activar = new ActivarSosUseCase(
      sos,
      new PrismaArbolConversacionalRepository(prisma),
      perfil,
      presentar,
    );
    finalizar = new FinalizarIntervencionSosUseCase(sos, sesiones);
    responder = new ProcesarRespuestaUseCase(
      new PrismaProcesarRespuestaRepository(prisma),
      new FormatoRespuestaAdapter(),
      new EstadoConversacionalService(),
      habilitacion,
    );

    const flujoSos = randomUUID();
    const reglaSos = randomUUID();
    await prisma.$transaction([
      prisma.$executeRaw`INSERT INTO chat.tipo_nodo (nombre) VALUES ('MENSAJE') ON CONFLICT (nombre) DO NOTHING`,
      prisma.$executeRaw`
        INSERT INTO usuario.usuarios (id_usuario, correo_electronico, contrasena_hash, rol)
        VALUES (${admin}::uuid, ${`${admin}@example.invalid`}, 'fixture-rf43', 'ADMINISTRATIVO')`,
      // Pregunta con salida explícita; los nodos TCC avanzan por orden.
      prisma.$executeRaw`
        INSERT INTO chat.flujo_conversacion (id_flujo, nombre, modalidad, version, creado_por)
        VALUES (${flujoSos}::uuid, 'SOS e2e', 'SOS', 2, ${admin}::uuid)`,
      prisma.$executeRaw`
        INSERT INTO chat.nodos (id_nodo, id_flujo, id_tipo_nodo, contenido, creado_por, es_nodo_inicial, es_nodo_final, orden)
        SELECT ${sosInicial}::uuid, ${flujoSos}::uuid, id_tipo_nodo,
          '{"texto":"Del 0 al 10, ¿qué tan fuerte es tu deseo de vapear ahora?","entrada":{"tipo":"ESCALA","min":0,"max":10,"paso":1,"obligatorio":false},"variable":{"codigo":"NIVEL_CRAVING"}}'::jsonb,
          ${admin}::uuid, true, false, 1
        FROM chat.tipo_nodo WHERE nombre = 'MENSAJE'
        UNION ALL
        SELECT ${inicioTcc}::uuid, ${flujoSos}::uuid, id_tipo_nodo, '{"texto":"Respira"}'::jsonb, ${admin}::uuid, false, false, 2
        FROM chat.tipo_nodo WHERE nombre = 'MENSAJE'
        UNION ALL
        SELECT ${sosFinal}::uuid, ${flujoSos}::uuid, id_tipo_nodo, '{"texto":"Lo lograste"}'::jsonb, ${admin}::uuid, false, true, 3
        FROM chat.tipo_nodo WHERE nombre = 'MENSAJE'`,
      prisma.$executeRaw`
        INSERT INTO chat.reglas_validaciones (id_regla_validacion, tipo_dato, obligatorio, mensaje_error, operador_condicion, valor_esperado)
        VALUES (${reglaSos}::uuid, 'NUMERICO', false, 'Selecciona un número o continúa', 'SIEMPRE', '{}'::jsonb)`,
      prisma.$executeRaw`
        INSERT INTO chat.reglas_nodos (id_flujo, id_nodo_origen, id_nodo_destino, id_regla_validacion, orden_evaluacion)
        VALUES (${flujoSos}::uuid, ${sosInicial}::uuid, ${inicioTcc}::uuid, ${reglaSos}::uuid, 1)`,
      prisma.$executeRaw`UPDATE chat.flujo_conversacion SET estado = 'PUBLICADO' WHERE id_flujo = ${flujoSos}::uuid`,
      // Flujo de terapia (grupal) para las sesiones que se pausan.
      prisma.$executeRaw`
        INSERT INTO chat.flujo_conversacion (id_flujo, nombre, modalidad, version, creado_por)
        VALUES (${flujoTerapia}::uuid, 'Terapia e2e', 'GRUPAL', 1, ${admin}::uuid)`,
      prisma.$executeRaw`
        INSERT INTO chat.nodos (id_nodo, id_flujo, id_tipo_nodo, contenido, creado_por, es_nodo_inicial, orden)
        SELECT ${terapiaInicial}::uuid, ${flujoTerapia}::uuid, id_tipo_nodo, '{"texto":"Hola"}'::jsonb, ${admin}::uuid, true, 1
        FROM chat.tipo_nodo WHERE nombre = 'MENSAJE'`,
    ]);
  });

  afterAll(async () => prisma?.$disconnect());

  async function estudianteConSesionActiva() {
    const usuario = randomUUID();
    const sesion = randomUUID();
    await prisma.$transaction([
      prisma.$executeRaw`
        INSERT INTO usuario.usuarios (id_usuario, correo_electronico, contrasena_hash)
        VALUES (${usuario}::uuid, ${`${usuario}@example.invalid`}, 'fixture-rf43')`,
      prisma.$executeRaw`
        INSERT INTO chat.sesiones (id_sesion, id_usuario, id_flujo_conversacional, version_arbol_utilizada, modalidad_activa, id_nodo_actual)
        VALUES (${sesion}::uuid, ${usuario}::uuid, ${flujoTerapia}::uuid, 1, 'GRUPAL', ${terapiaInicial}::uuid)`,
      prisma.$executeRaw`INSERT INTO chat.estado_sesiones (id_sesion) VALUES (${sesion}::uuid)`,
    ]);
    return { usuario, sesion };
  }

  const continuar = (
    idNodo: string,
    secuencia: number,
  ): ProcesarRespuestaDtoRequest => ({
    id_interaccion: randomUUID(),
    id_nodo: idNodo,
    secuencia,
    tipo_entrada: 'CONTINUAR',
    valor: null,
    timestamp_interaccion: new Date().toISOString(),
    estado_conectividad: 'EN_LINEA',
  });

  const escala = (valor: number | null): ProcesarRespuestaDtoRequest => ({
    ...continuar(sosInicial, 1),
    tipo_entrada: 'ESCALA',
    valor,
  });

  const niveles = (idSesion: string) => prisma.$queryRaw`
    SELECT codigo_variable, (valor #>> '{}')::integer AS valor
    FROM chat.variables_etiquetadas WHERE id_sesion = ${idSesion}::uuid`;

  async function eventoSos(idIntervencion: string) {
    const reservados = await eventos.reservarPendientes(30_000);
    return reservados.find(
      (e): e is EventoSosActivado =>
        e.tipo === 'CHAT_SOS_ACTIVADO' && e.id_intervencion === idIntervencion,
    );
  }

  it('activa, pausa la terapia, completa el sub-árbol, finaliza y deja el evento para M05', async () => {
    const { usuario, sesion } = await estudianteConSesionActiva();

    const activada = await activar.execute(usuario);

    expect(activada.sesion_pausada).toEqual({ id_sesion: sesion });
    expect(activada.nodo_actual).toMatchObject({
      id_nodo: sosInicial,
      es_terminal: false,
      entrada: { tipo: 'ESCALA', min: 0, max: 10, paso: 1, obligatorio: false },
    });
    expect(
      Date.parse(activada.fin_maximo_servidor) -
        Date.parse(activada.inicio_servidor),
    ).toBe(60_000);
    const [estadoTerapia] = await prisma.$queryRaw<
      { estado: string; motivo: string | null; pausa: boolean }[]
    >`
      SELECT estado_actual::text AS estado, motivo_pausa::text AS motivo, fecha_pausa IS NOT NULL AS pausa
      FROM chat.estado_sesiones WHERE id_sesion = ${sesion}::uuid`;
    expect(estadoTerapia).toEqual({
      estado: 'PAUSADA',
      motivo: 'SOS_CRAVING',
      pausa: true,
    });

    // Doble toque: la intervención vigente no se duplica.
    await expect(activar.execute(usuario)).rejects.toBeInstanceOf(
      IntervencionSosEnCursoException,
    );

    // RF-32 retoma la sesión de terapia, nunca la SOS.
    const pendiente = await sesiones.buscarUltimaNoCompletada(usuario);
    expect(pendiente?.idSesion).toBe(sesion);
    expect(pendiente?.idNodoActual).toBe(terapiaInicial);

    const pregunta = await responder.execute(
      activada.id_sesion_sos,
      usuario,
      escala(7),
    );
    expect(pregunta).toMatchObject({
      estado_sesion: 'ACTIVA',
      transicion: { id_nodo_destino: inicioTcc, es_terminal: false },
    });
    await expect(niveles(activada.id_sesion_sos)).resolves.toEqual([
      { codigo_variable: 'NIVEL_CRAVING', valor: 7 },
    ]);
    const paso = await responder.execute(
      activada.id_sesion_sos,
      usuario,
      continuar(inicioTcc, 2),
    );
    expect(paso.estado_sesion).toBe('COMPLETADA');
    await expect(eventoSos(activada.id_intervencion)).resolves.toBeUndefined();

    const fin = await finalizar.execute(
      activada.id_intervencion,
      usuario,
      MotivoFinalizacionSos.COMPLETADA,
    );
    expect(fin.estado).toBe('COMPLETA');
    expect(fin.duracion_segundos).toBeGreaterThanOrEqual(0);
    expect(fin.duracion_segundos).toBeLessThanOrEqual(60);
    expect(fin.sesion_pausada).toEqual({
      id_sesion: sesion,
      id_nodo_actual: terapiaInicial,
    });

    await expect(
      finalizar.execute(
        activada.id_intervencion,
        usuario,
        MotivoFinalizacionSos.COMPLETADA,
      ),
    ).rejects.toBeInstanceOf(IntervencionSosFinalizadaException);

    const filas = await prisma.$queryRaw<{ tipo: string }[]>`
      SELECT tipo_evento::text AS tipo FROM chat.eventos_seguimiento
      WHERE id_usuario = ${usuario}::uuid`;
    expect(filas).toEqual([{ tipo: 'CHAT_SOS_ACTIVADO' }]);
    const [intervencion] = await prisma.$queryRaw<{ fecha_activacion: Date }[]>`
      SELECT fecha_activacion FROM chat.intervenciones_sos
      WHERE id_intervencion = ${activada.id_intervencion}::uuid`;

    const evento = await eventoSos(activada.id_intervencion);
    expect(evento).toMatchObject({
      tipo: 'CHAT_SOS_ACTIVADO',
      version: '2.0',
      id_intervencion: activada.id_intervencion,
      id_sesion: activada.id_sesion_sos,
      timestamp_activacion: intervencion.fecha_activacion.toISOString(),
      tipo_craving: 'POSITIVO',
      duracion_intervencion: fin.duracion_segundos,
      estado_intervencion: 'COMPLETA',
      nivel_deseo_reportado: 7,
      estado_sesion_anterior: 'ACTIVA',
    });
    expect(evento).not.toHaveProperty('nivel_craving');
    expect(
      (await sesiones.buscarUltimaNoCompletada(usuario))?.estadoActual,
    ).toBe('PAUSADA');
  });

  it('permite omitir la pregunta, avanza y termina con nivel null', async () => {
    const { usuario } = await estudianteConSesionActiva();
    const activada = await activar.execute(usuario);
    const paso = await responder.execute(
      activada.id_sesion_sos,
      usuario,
      escala(null),
    );
    expect(paso).toMatchObject({
      estado_sesion: 'ACTIVA',
      transicion: { id_nodo_destino: inicioTcc },
    });
    await expect(niveles(activada.id_sesion_sos)).resolves.toEqual([]);
    await responder.execute(
      activada.id_sesion_sos,
      usuario,
      continuar(inicioTcc, 2),
    );
    await expect(
      finalizar.execute(
        activada.id_intervencion,
        usuario,
        MotivoFinalizacionSos.COMPLETADA,
      ),
    ).resolves.toMatchObject({ estado: 'COMPLETA' });
    await expect(eventoSos(activada.id_intervencion)).resolves.toMatchObject({
      nivel_deseo_reportado: null,
    });
  });

  it('cierra por abandono del estudiante antes de responder sin asumir un nivel', async () => {
    const { usuario } = await estudianteConSesionActiva();
    const activada = await activar.execute(usuario);
    await expect(
      finalizar.execute(
        activada.id_intervencion,
        usuario,
        MotivoFinalizacionSos.CERRADA_POR_USUARIO,
      ),
    ).resolves.toMatchObject({ estado: 'INCOMPLETA' });
    await expect(niveles(activada.id_sesion_sos)).resolves.toEqual([]);
    await expect(eventoSos(activada.id_intervencion)).resolves.toMatchObject({
      estado_intervencion: 'INCOMPLETA',
      nivel_deseo_reportado: null,
    });
  });

  it.each(['cliente', 'cron'] as const)(
    'rechaza respuestas vencidas y cierra por %s como INCOMPLETA en 60 s',
    async (cierre) => {
      const { usuario } = await estudianteConSesionActiva();
      const activada = await activar.execute(usuario);
      // Simula una activación de hace 2 minutos (el CHECK exige límite = inicio + 60 s).
      await prisma.$executeRaw`
      UPDATE chat.intervenciones_sos
      SET fecha_activacion = now() - interval '120 seconds',
          fecha_limite = now() - interval '60 seconds'
      WHERE id_intervencion = ${activada.id_intervencion}::uuid`;

      await expect(
        responder.execute(activada.id_sesion_sos, usuario, escala(7)),
      ).rejects.toBeInstanceOf(TiempoSosAgotadoException);

      if (cierre === 'cron') await sos.expirarVencidas(100);
      else
        await finalizar.execute(
          activada.id_intervencion,
          usuario,
          MotivoFinalizacionSos.TIEMPO_AGOTADO,
        );

      const [fila] = await prisma.$queryRaw<
        { estado: string; duracion: number }[]
      >`
      SELECT estado::text AS estado, duracion_segundos AS duracion
      FROM chat.intervenciones_sos WHERE id_intervencion = ${activada.id_intervencion}::uuid`;
      expect(fila).toEqual({ estado: 'INCOMPLETA', duracion: 60 });
      await expect(eventoSos(activada.id_intervencion)).resolves.toMatchObject({
        estado_intervencion: 'INCOMPLETA',
        duracion_intervencion: 60,
        nivel_deseo_reportado: null,
      });

      // Con la anterior cerrada, un nuevo toque activa otra intervención.
      const otra = await activar.execute(usuario);
      expect(otra.id_intervencion).not.toBe(activada.id_intervencion);
      // La terapia ya estaba pausada: se ofrece retomarla sin volver a pausar.
      expect(otra.sesion_pausada).toEqual(activada.sesion_pausada);
    },
  );

  it('publica una versión nueva reemplazando la anterior, sin chocar con el índice único', async () => {
    const repositorio = new PrismaArbolConversacionalRepository(prisma);
    const [{ id_flujo: anterior }] = await prisma.$queryRaw<
      { id_flujo: string }[]
    >`SELECT id_flujo FROM chat.flujo_conversacion WHERE modalidad = 'SOS' AND estado = 'PUBLICADO'`;
    const arbol = (await repositorio.obtenerArbol(anterior))!;
    const borrador = arbol.clonar(arbol.flujo.version + 1, admin);
    await repositorio.guardarArbolClonado(borrador, anterior, admin);
    const nuevo = (await repositorio.obtenerArbol(borrador.flujo.idFlujo))!;
    const archivado = (await repositorio.obtenerArbol(anterior))!.flujo;

    await repositorio.guardarFlujos(
      [archivado.archivar(new Date()), nuevo.flujo.publicar(new Date())],
      admin,
    );

    await expect(
      prisma.$queryRaw`SELECT id_flujo, estado::text FROM chat.flujo_conversacion WHERE modalidad = 'SOS' ORDER BY version`,
    ).resolves.toEqual([
      { id_flujo: anterior, estado: 'ARCHIVADO' },
      { id_flujo: borrador.flujo.idFlujo, estado: 'PUBLICADO' },
    ]);
  });

  it('el borrador SOS nace con su nodo y se puede publicar tras completarlo', async () => {
    const repositorio = new PrismaArbolConversacionalRepository(prisma);
    const variables = new VariableNodoService(
      new PrismaTaxonomiaVariablesRepository(prisma),
    );
    // El SOS no tiene unidad temporal: estas reglas no consultan el cronograma.
    const unidades = new UnidadFlujoService({} as never);
    const crear = new CrearFlujoSosUseCase(
      repositorio,
      new CrearFlujoSinPerfilService(repositorio),
      variables,
    );

    const { id_flujo } = await crear.execute({ nombre: 'SOS panel' }, admin);
    const borrador = (await repositorio.obtenerArbol(id_flujo))!;
    expect(borrador.nodos).toHaveLength(1);
    expect(borrador.transiciones).toHaveLength(0);
    const [inicial] = borrador.nodos;
    const auditoria = await repositorio.listarAuditoriaArbol(id_flujo);
    expect(auditoria.map(({ accion, idObjeto }) => [accion, idObjeto])).toEqual(
      [
        ['CREAR_FLUJO', null],
        ['CREAR_NODO', inicial.idNodo],
      ],
    );

    // Psicología cambia el texto sin tocar la escala.
    await new ActualizarNodoConversacionalUseCase(
      repositorio,
      variables,
      unidades,
    ).execute(
      inicial.idNodo,
      {
        contenido: {
          ...inicial.contenido,
          bloques: [{ orden: 1, tipo: 'TEXTO', texto: '¿Cuántas ganas?' }],
        },
      },
      admin,
    );
    const final = await new CrearNodoConversacionalUseCase(
      repositorio,
      variables,
      unidades,
    ).execute(
      id_flujo,
      {
        id_tipo_nodo: inicial.idTipoNodo,
        contenido: {
          bloques: [{ orden: 1, tipo: 'TEXTO', texto: 'Lo lograste' }],
        },
        orden: 2,
        es_nodo_inicial: false,
        es_nodo_final: true,
      },
      admin,
    );
    await new CrearTransicionConversacionalUseCase(repositorio).execute(
      id_flujo,
      {
        id_nodo_origen: inicial.idNodo,
        id_nodo_destino: final.id_nodo,
        regla_validacion: { operador_condicion: 'SIEMPRE' },
      } as never,
      admin,
    );
    const completo = (await repositorio.obtenerArbol(id_flujo))!;
    expect(completo.transiciones[0].reglaValidacion?.obligatorio).toBe(false);

    await new PublicarFlujoUseCase(repositorio, variables, unidades).execute(
      id_flujo,
      admin,
    );

    await expect(
      prisma.$queryRaw`SELECT id_flujo FROM chat.flujo_conversacion WHERE modalidad = 'SOS' AND estado = 'PUBLICADO'`,
    ).resolves.toEqual([{ id_flujo }]);
  });

  it('si el nodo no se puede guardar, no queda el borrador', async () => {
    const repositorio = new PrismaArbolConversacionalRepository(prisma);
    const version =
      (await repositorio.obtenerUltimaVersionSinPerfil(
        ModalidadConversacional.SOS,
      )) + 1;
    const flujo = FlujoConversacional.crearSinPerfil(
      ModalidadConversacional.SOS,
      'SOS roto',
      version,
      admin,
      null,
    );
    const nodo = NodoConversacional.crear(
      flujo.idFlujo,
      { idTipoNodo: randomUUID(), nombre: 'MENSAJE' },
      { bloques: [{ orden: 1, tipo: 'TEXTO', texto: 'x' }] },
      true,
      1,
      null,
      admin,
    );

    await expect(
      repositorio.guardarFlujo(flujo, admin, nodo),
    ).rejects.toThrow();
    await expect(repositorio.obtenerFlujo(flujo.idFlujo)).resolves.toBeNull();
  });
});
