import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { ColaRecalculoRepository } from '../../src/modules/seguimiento/application/ports/cola-recalculo.repository';
import { RecalculoCron } from '../../src/modules/seguimiento/infrastructure/cron/recalculo.cron';
import { SeguimientoModule } from '../../src/modules/seguimiento/seguimiento.module';

const urlPruebas = process.env.RF469_TEST_DATABASE_URL;
const conPostgres = urlPruebas ? describe : describe.skip;
const esperarVentana = () => new Promise((ok) => setTimeout(ok, 2_100));

conPostgres('RF-56: motor de recálculo selectivo (HU #469)', () => {
  let propietario: PrismaService;
  let backend: PrismaService;
  let modulo: TestingModule;

  beforeAll(async () => {
    const url = new URL(urlPruebas!);
    if (
      url.hostname !== '127.0.0.1' ||
      !/^\/brisa_rf469_[a-z0-9_]+$/u.test(url.pathname)
    ) {
      throw new Error(
        'El motor de recálculo requiere una base desechable brisa_rf469_*.',
      );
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
        SeguimientoModule,
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(backend)
      .compile();
  }, 45_000);

  afterAll(async () => {
    await modulo?.close();
    await backend?.$disconnect();
    await propietario?.$disconnect();
  });

  beforeEach(async () => {
    await propietario.$executeRaw`DELETE FROM seguimiento.cola_recalculo`;
  });

  async function crearEstudiante(): Promise<string> {
    const id = randomUUID();
    await propietario.$executeRaw`
      INSERT INTO usuario.usuarios (id_usuario, correo_electronico, contrasena_hash, rol)
      VALUES (${id}::uuid, ${`${id}@example.invalid`}, 'fixture', 'ESTUDIANTE')`;
    return id;
  }

  async function encolar(id: string, fuente: string): Promise<void> {
    await backend.$executeRaw`
      SELECT seguimiento.fn_encolar_recalculo(${id}::uuid, ${fuente}::seguimiento.fuente_evento_enum)`;
  }

  async function procesar(): Promise<void> {
    await modulo.get(RecalculoCron).ejecutar();
  }

  const cola = (id: string) => propietario.$queryRaw<object[]>`
    SELECT estado::text, fuentes::text[] FROM seguimiento.cola_recalculo
    WHERE id_usuario = ${id}::uuid ORDER BY fecha_creacion`;

  const bitacora = (id: string) => propietario.$queryRaw<object[]>`
    SELECT fuente::text FROM seguimiento.bitacora_recalculo
    WHERE id_usuario = ${id}::uuid AND tipo_proceso = 'RECALCULO' ORDER BY id_bitacora`;

  it('dos eventos en menos de 2 s producen una sola ejecución y una entrada en la bitácora', async () => {
    const id = await crearEstudiante();
    await encolar(id, 'NUEVA_SESION_CHAT');
    await encolar(id, 'NUEVA_ENTRADA_DIARIO');
    await esperarVentana();
    await procesar();

    await expect(cola(id)).resolves.toEqual([
      {
        estado: 'COMPLETADO',
        fuentes: ['NUEVA_SESION_CHAT', 'NUEVA_ENTRADA_DIARIO'],
      },
    ]);
    await expect(bitacora(id)).resolves.toHaveLength(1);
  }, 20_000);

  it('un evento posterior no arrastra las fuentes ya procesadas', async () => {
    const id = await crearEstudiante();
    await encolar(id, 'NUEVA_SESION_CHAT');
    await esperarVentana();
    await procesar();
    await encolar(id, 'NUEVA_ENTRADA_DIARIO');
    await esperarVentana();
    await procesar();

    await expect(cola(id)).resolves.toEqual([
      { estado: 'COMPLETADO', fuentes: ['NUEVA_SESION_CHAT'] },
      { estado: 'COMPLETADO', fuentes: ['NUEVA_ENTRADA_DIARIO'] },
    ]);
    await expect(bitacora(id)).resolves.toEqual([
      { fuente: 'NUEVA_SESION_CHAT' },
      { fuente: 'NUEVA_ENTRADA_DIARIO' },
    ]);
  }, 20_000);

  describe('cola de recálculo', () => {
    const repo = () => modulo.get(ColaRecalculoRepository);
    const encolarYa = (id: string, fuente: string) => backend.$executeRaw`
      SELECT seguimiento.fn_encolar_recalculo(${id}::uuid,
        ${fuente}::seguimiento.fuente_evento_enum, NULL, interval '0')`;

    it('dos procesos no reclaman el mismo trabajo', async () => {
      const id = await crearEstudiante();
      await encolarYa(id, 'NUEVA_SESION_CHAT');

      const reclamados = await Promise.all([
        repo().reclamar(),
        repo().reclamar(),
      ]);

      expect(reclamados.filter(Boolean)).toHaveLength(1);
    });

    it('un evento nuevo no espera el plazo de un reintento ni hereda sus intentos', async () => {
      const id = await crearEstudiante();
      await encolarYa(id, 'NUEVA_SESION_CHAT');
      const primero = await repo().reclamar();
      await repo().finalizar(primero!.idTrabajo, 'FALLIDO', 'fallo', 60_000);

      await encolarYa(id, 'NUEVA_ENTRADA_DIARIO');

      await expect(repo().reclamar()).resolves.toMatchObject({
        idUsuario: id,
        intentos: 1,
        fuentes: ['NUEVA_SESION_CHAT', 'NUEVA_ENTRADA_DIARIO'],
      });
    });

    it('recupera un trabajo colgado y, sin intentos disponibles, lo cierra', async () => {
      const id = await crearEstudiante();
      await encolarYa(id, 'NUEVA_SESION_CHAT');
      await repo().reclamar();
      const envejecer = () => propietario.$executeRaw`
        UPDATE seguimiento.cola_recalculo SET reclamado_en = now() - interval '2 minutes'
        WHERE id_usuario = ${id}::uuid AND estado = 'EN_PROCESO'`;
      await expect(repo().recuperarColgados(60_000, 5)).resolves.toBe(0);

      await envejecer();
      await expect(repo().recuperarColgados(60_000, 5)).resolves.toBe(1);
      await expect(repo().reclamar()).resolves.toMatchObject({ intentos: 2 });

      await repo().marcar(id, ['RACHA'], 'CALCULANDO');
      await envejecer();
      await expect(repo().recuperarColgados(60_000, 1)).resolves.toBe(1);
      await expect(cola(id)).resolves.toMatchObject([{ estado: 'COMPLETADO' }]);
      await expect(
        propietario.$queryRaw`
          SELECT estado::text, ultimo_error FROM seguimiento.estado_indicadores
          WHERE id_usuario = ${id}::uuid`,
      ).resolves.toEqual([
        { estado: 'ERROR_CALCULO', ultimo_error: 'TRABAJO_COLGADO' },
      ]);
      await expect(bitacora(id)).resolves.toEqual([
        { fuente: 'NUEVA_SESION_CHAT' },
      ]);
    });

    it('purga solo los trabajos finalizados con más de 7 días', async () => {
      const id = await crearEstudiante();
      for (const dias of [8, 1]) {
        await encolarYa(id, 'NUEVA_SESION_CHAT');
        const trabajo = await repo().reclamar();
        await repo().finalizar(trabajo!.idTrabajo, 'EXITOSO', null, null);
        await propietario.$executeRaw`
          UPDATE seguimiento.cola_recalculo SET fecha_creacion = now() - make_interval(days => ${dias}::int)
          WHERE id_trabajo = ${trabajo!.idTrabajo}::uuid`;
      }
      await encolarYa(id, 'NUEVA_ENTRADA_DIARIO');

      await expect(repo().purgarFinalizados()).resolves.toBe(1);
      await expect(cola(id)).resolves.toHaveLength(2);
    });

    it('toma los indicadores de la tabla, sin repetir y en orden', async () => {
      await expect(
        repo().indicadoresPara(['NUEVA_ENTRADA_DIARIO', 'NUEVA_SESION_CHAT']),
      ).resolves.toEqual([
        'FRECUENCIA_CONSUMO',
        'TENDENCIA_CONSUMO',
        'RACHA',
        'PATRONES_CRAVING',
        'DISTRIBUCION_EMOCIONAL',
        'CRAVING_UNIDAD',
        'ASOCIACION_EMOCION_CRAVING',
        'ADHERENCIA_SESIONES',
        'USO_DIARIO',
        'ADHERENCIA_GLOBAL',
        'INACTIVIDAD',
        'LOGROS',
        'VISTA_COHORTE',
      ]);
    });

    it('un cierre vencido encola el cierre y el recálculo programado una sola vez', async () => {
      const id = await crearEstudiante();
      await repo().agendarCierre(id, new Date(Date.now() - 1_000));

      await expect(repo().encolarCierresVencidos()).resolves.toBe(1);
      await expect(repo().encolarCierresVencidos()).resolves.toBe(0);
      // La fila queda aplazada: si el cierre no llega a calcularse, se repite.
      await expect(
        propietario.$queryRaw`
          SELECT proximo_cierre > now() AS aplazado FROM seguimiento.agenda_cierres
          WHERE id_usuario = ${id}::uuid`,
      ).resolves.toEqual([{ aplazado: true }]);
      await expect(cola(id)).resolves.toEqual([
        {
          estado: 'PENDIENTE',
          fuentes: ['RECALCULO_PROGRAMADO', 'CIERRE_UNIDAD'],
        },
      ]);
    });
  });
});
