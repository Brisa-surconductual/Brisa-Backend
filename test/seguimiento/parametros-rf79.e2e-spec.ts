import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuditoriaService } from '../../src/modules/administrativo/application/services/auditoria.service';
import { ActualizarUmbralUseCase } from '../../src/modules/administrativo/application/use-cases/configuracion/actualizar-umbral.use-case';
import { UmbralesSeguimientoAdapter } from '../../src/modules/administrativo/infrastructure/seguimiento/umbrales-seguimiento.adapter';
import { ParametrosVigentesPort } from '../../src/modules/seguimiento/application/ports/parametros-vigentes.port';
import { SeguimientoModule } from '../../src/modules/seguimiento/seguimiento.module';

const urlPruebas = process.env.RF79_TEST_DATABASE_URL;
const describir = urlPruebas ? describe : describe.skip;
const idAdmin = randomUUID();
const idCoordinador = randomUUID();
const idEstudiante = randomUUID();

const contexto = (idUsuario: string) => ({
  idUsuario,
  idSesion: randomUUID(),
  direccionIp: '127.0.0.1',
});

describir('RF-79 con PostgreSQL', () => {
  let prisma: PrismaService;
  let db: PrismaService;
  let modulo: TestingModule;
  let parametrosVigentes: ParametrosVigentesPort;
  let adaptar: UmbralesSeguimientoAdapter;
  let actualizar: ActualizarUmbralUseCase;
  const registrarDiferido = jest.fn().mockResolvedValue('ENCOLADO');
  const actor = { id_usuario_administrativo: idAdmin };

  beforeAll(async () => {
    const url = new URL(urlPruebas!);
    if (
      url.hostname !== '127.0.0.1' ||
      !/^\/brisa_rf79_[a-z0-9_]+$/u.test(url.pathname)
    ) {
      throw new Error(
        'RF-79 requiere una base desechable brisa_rf79_* recién migrada en 127.0.0.1.',
      );
    }
    const anterior = process.env.DATABASE_URL;
    try {
      process.env.DATABASE_URL = url.toString();
      prisma = new PrismaService();
      url.username = 'dev_backend';
      process.env.DATABASE_URL = url.toString();
      db = new PrismaService();
    } finally {
      if (anterior === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = anterior;
    }

    await prisma.$connect();
    await db.$connect();
    for (const [id, rol] of [
      [idAdmin, 'ADMINISTRATIVO'],
      [idCoordinador, 'COORDINADOR_PSI'],
      [idEstudiante, 'ESTUDIANTE'],
    ]) {
      await prisma.$executeRaw`
        INSERT INTO usuario.usuarios (id_usuario, correo_electronico, contrasena_hash, rol)
        VALUES (${id}::uuid, ${id + '@example.invalid'}, 'fixture-rf79', ${rol}::usuario.rol_enum)
      `;
    }
    modulo = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot({ global: true }),
        SeguimientoModule,
      ],
      providers: [UmbralesSeguimientoAdapter],
    })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();
    await modulo.init();
    parametrosVigentes = modulo.get(ParametrosVigentesPort);
    adaptar = modulo.get(UmbralesSeguimientoAdapter);
    actualizar = new ActualizarUmbralUseCase(adaptar, {
      registrarDiferido,
    } as unknown as AuditoriaService);
  }, 30_000);

  beforeEach(() => {
    registrarDiferido.mockClear();
  });

  afterAll(async () => {
    await modulo?.close();
    await db?.$disconnect();
    await prisma?.$disconnect();
  });

  it('lee los 13 parámetros persistidos, con unidad, fecha y etiqueta externa', async () => {
    const items = await adaptar.listarUmbrales();
    expect(items).toHaveLength(13);
    expect(
      items.find((x) => x.tipo_umbral === 'CRAVING_ELEVADO'),
    ).toMatchObject({
      valor: 3,
      unidad_medida: 'puntaje',
      fecha_actualizacion: expect.stringMatching(/Z$/u) as unknown,
    });
    expect(
      items.find((x) => x.tipo_umbral === 'CLASIFICACION_PROGRESO'),
    ).toMatchObject({
      valor: expect.arrayContaining([
        { nivel: 'COMPLETADO', min: 75, max: 100 },
      ]) as unknown,
    });
    expect(
      items.find((x) => x.tipo_umbral === 'PESOS_ADHERENCIA'),
    ).toMatchObject({
      unidad_medida: 'proporcion',
      valor: { chat: 0.5, diario: 0.3, gamificacion: 0.1, notificaciones: 0.1 },
    });
  });

  it('no modifica versión, fecha, historial ni bitácora para un no-op', async () => {
    const leer = () => prisma.$queryRaw`
      SELECT version, fecha_actualizacion, actualizado_por FROM seguimiento.parametros
      WHERE tipo_parametro = 'INACTIVIDAD'
    `;
    const antes = await leer();
    await expect(
      actualizar.executeAtomico(contexto(idAdmin), 'INACTIVIDAD', {
        valor_nuevo: 7,
        valor_anterior_esperado: 7,
      }),
    ).resolves.toEqual({
      tipo_umbral: 'INACTIVIDAD',
      valor_anterior: 7,
      valor_vigente: 7,
      unidad_medida: 'dias',
      cambio_aplicado: false,
    });
    await expect(leer()).resolves.toEqual(antes);
    await expect(prisma.$queryRaw`
      SELECT id_historial FROM seguimiento.parametros_historial WHERE tipo_parametro = 'INACTIVIDAD'
    `).resolves.toEqual([]);
    expect(registrarDiferido).not.toHaveBeenCalled();
    await expect(
      adaptar.actualizarUmbral('INACTIVIDAD', 7, 6, actor),
    ).rejects.toMatchObject({ codigo: 'CONFLICTO_CONCURRENCIA_UMBRAL' });
  });

  it('persiste el cambio, registra al actor y deja intactos snapshots y cola de cálculo', async () => {
    const ctx = contexto(idAdmin);
    const anterior = await parametrosVigentes.obtenerSnapshot();
    const cola = () =>
      prisma.$queryRaw`SELECT count(*) AS total FROM seguimiento.cola_recalculo`;
    const antes = await cola();

    await expect(
      actualizar.executeAtomico(ctx, 'CRAVING_ELEVADO', {
        valor_nuevo: 4,
        valor_anterior_esperado: anterior.CRAVING_ELEVADO,
        justificacion_cambio: 'Acordado con psicología',
      }),
    ).resolves.toEqual({
      tipo_umbral: 'CRAVING_ELEVADO',
      valor_anterior: 3,
      valor_vigente: 4,
      unidad_medida: 'puntaje',
      cambio_aplicado: true,
    });

    const historial = await prisma.$queryRaw<{ fecha_cambio: Date }[]>`
      SELECT valor_anterior, valor_nuevo, actualizado_por, fecha_cambio, version
      FROM seguimiento.parametros_historial WHERE tipo_parametro = 'CRAVING_ELEVADO'
    `;
    expect(historial).toEqual([
      {
        valor_anterior: 3,
        valor_nuevo: 4,
        actualizado_por: idAdmin,
        fecha_cambio: expect.any(Date) as unknown,
        version: 2,
      },
    ]);
    expect(registrarDiferido).toHaveBeenCalledWith(
      ctx,
      expect.objectContaining({
        accion: 'CONFIGURACION_UMBRALES',
        detalle: {
          tipo_umbral: 'CRAVING_ELEVADO',
          valor_anterior: 3,
          valor_nuevo: 4,
          unidad_medida: 'puntaje',
          justificacion_cambio: 'Acordado con psicología',
          fecha_actualizacion: historial[0].fecha_cambio.toISOString(),
        },
      }),
      { reintentarSiFalla: true },
    );
    await expect(cola()).resolves.toEqual(antes);
    const vigente = await parametrosVigentes.obtenerSnapshot();
    expect(anterior.CRAVING_ELEVADO).toBe(3);
    expect(vigente.CRAVING_ELEVADO).toBe(4);
    vigente.PESOS_ADHERENCIA.chat = 999;
    expect(
      (await parametrosVigentes.obtenerSnapshot()).PESOS_ADHERENCIA.chat,
    ).toBe(0.5);
  });

  it('solo permite una actualización cuando compiten dos administradores', async () => {
    const concurrentes = await Promise.allSettled([
      adaptar.actualizarUmbral('AUSENCIA_RUPTURA_RACHA', 3, 2, actor),
      adaptar.actualizarUmbral('AUSENCIA_RUPTURA_RACHA', 4, 2, {
        id_usuario_administrativo: idCoordinador,
      }),
    ]);
    expect(concurrentes.filter((x) => x.status === 'fulfilled')).toHaveLength(
      1,
    );
    expect(concurrentes.find((x) => x.status === 'rejected')).toMatchObject({
      reason: { tipo: 'CONFLICTO', codigo: 'CONFLICTO_CONCURRENCIA_UMBRAL' },
    });
    await expect(prisma.$queryRaw`
      SELECT version FROM seguimiento.parametros_historial WHERE tipo_parametro = 'AUSENCIA_RUPTURA_RACHA'
    `).resolves.toEqual([{ version: 2 }]);
  });

  it('traduce un rol no permitido por la base sin aplicar el cambio', async () => {
    await expect(
      adaptar.actualizarUmbral('NIVEL_CRAVING_SOS', 4, 3, {
        id_usuario_administrativo: idEstudiante,
      }),
    ).rejects.toMatchObject({ tipo: 'PROHIBIDO', codigo: 'ACCESO_DENEGADO' });
    expect((await parametrosVigentes.obtenerSnapshot()).NIVEL_CRAVING_SOS).toBe(
      3,
    );
  });
});
