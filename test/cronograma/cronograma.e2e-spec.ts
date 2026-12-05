import {
  ExecutionContext,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { RolesGuard } from '../../src/shared/presentation/guards/role-guard';
import { ActualizarDisponibilidadContenidoUseCase } from '../../src/modules/cronograma/application/use-cases/contenido/actualizar-disponibilidad-contenido.use-case';
import { AsociarContenidoUnidadTemporalUseCase } from '../../src/modules/cronograma/application/use-cases/asociasion-unidad-temporal-contenido/asociar-contenido-unidad-temporal.use-case';
import { ActualizarContenidoUseCase } from '../../src/modules/cronograma/application/use-cases/contenido/actualizar-contenido.use-case';
import { CrearContenidoUseCase } from '../../src/modules/cronograma/application/use-cases/contenido/crear-contenido.use-case';
import { CrearRecursoContenidoUseCase } from '../../src/modules/cronograma/application/use-cases/recurso-contenido/crear-recurso-contenido.use-case';
import { CreacionUnidadTemporalUseCase } from '../../src/modules/cronograma/application/use-cases/unidad-temporal/crear-unidad-temporal.use-case';
import { EliminarContenidoUseCase } from '../../src/modules/cronograma/application/use-cases/contenido/eliminar-contenido.use-case';
import { ListarModulosDestinoUseCase } from '../../src/modules/cronograma/application/use-cases/modulos/listar-modulos-destino.use-case';
import { ReordenarRecursosContenidoUseCase } from '../../src/modules/cronograma/application/use-cases/recurso-contenido/reordenar-recursos-contenido.use-case';
import { SolicitarUrlSubidaRecursoUseCase } from '../../src/modules/cronograma/application/use-cases/recurso-contenido/solicitar-url-subida-recurso.use-case';
import { ActualizarUnidadTemporalUseCase } from '../../src/modules/cronograma/application/use-cases/unidad-temporal/actualizar-unidad-temporal.use-case';
import { EliminarAsociacionContenidoUnidadTemporalUseCase } from '../../src/modules/cronograma/application/use-cases/asociasion-unidad-temporal-contenido/eliminar-asosiacion-contenido-unidad-temporal.use-case';
import { RegistrarPausaAdministrativaUseCase } from '../../src/modules/cronograma/application/use-cases/pausa-administrativa/registrar-pausa-administrativa.use-case';
import { ConsultarPausasAdministrativasUsuarioUseCase } from '../../src/modules/cronograma/application/use-cases/pausa-administrativa/consultar-pausas-administrativas-usuario.use-case';
import { AnularPausaAdministrativaUseCase } from '../../src/modules/cronograma/application/use-cases/pausa-administrativa/anular-pausa-administrativa.use-case';
import { EliminarUnidadTemporalUseCase } from '../../src/modules/cronograma/application/use-cases/unidad-temporal/eliminar-unidad-temporal.use-case';
import { CronogramaCalendarioUseCase } from '../../src/modules/cronograma/application/use-cases/cronograma/cronograma-calendario.use-case';
import { CatologoContenitosUseCase } from '../../src/modules/cronograma/application/use-cases/contenido/catalogo-contenitos.use-case';
import { CrearCronogramaUseCase } from '../../src/modules/cronograma/application/use-cases/cronograma/crear-cronograma.use-case';
import { ObtenerCronogramasUseCase } from '../../src/modules/cronograma/application/use-cases/cronograma/obtener-cronogrmas.use-case';
import { ObtenerUnidadesTemporalesUseCase } from '../../src/modules/cronograma/application/use-cases/unidad-temporal/obtener-unidades-temporales.use-case';
import { ConsultarPausasAdministraivasUseCase } from '../../src/modules/cronograma/application/use-cases/pausa-administrativa/consultar-pausas-administraivas.use-case';
import {
  ActualizarRecursoContenidoUseCase,
  EliminarRecursoContenidoUseCase,
  ListarRecursosContenidoUseCase,
} from '../../src/modules/cronograma/application/use-cases/recurso-contenido/gestionar-recurso-contenido.use-cases';
import { TipoContenido } from '../../src/modules/cronograma/domain/enums/tipo-contenido.enum';
import { ContenidoCronogramaActivoException } from '../../src/modules/cronograma/domain/exeption/contenido-cronograma/contenido-cronograma-activo.exception';
import { ConsultarCronogramaAsignadoParticipanteUseCase } from '../../src/modules/cronograma/application/use-cases/pausa-administrativa/consultar-cronograma-asignado-participante.use-case';
import { PausaAdministrativaException } from '../../src/modules/cronograma/application/exceptions/pausa-administrativa.exception';
import { PausaAdministrativaNoEncontradaException } from '../../src/modules/cronograma/domain/exeption/pausa-administrativa/pausa-administrativa-no-encontrada.exception';
import { CronogramaController } from '../../src/modules/cronograma/presentation/cronograma.controller';
import { CsrfSessionGuard } from '../../src/modules/usuarios/presentation/guards/csrf-session.guard';
import { SessionAuthGuard } from '../../src/modules/usuarios/presentation/guards/session-auth.guard';
import { SessionScopeGuard } from '../../src/modules/usuarios/presentation/guards/session-scope.guard';

describe('Cronograma - endpoints propios (e2e)', () => {
  const idContenido = '00000000-0000-4000-8000-000000000001';
  const idUsuario = '00000000-0000-4000-8000-000000000002';
  const idAdministrador = '00000000-0000-4000-8000-000000000003';
  const idPausa = '00000000-0000-4000-8000-000000000004';
  const crearUnidadTemporal = { execute: jest.fn() };
  const crearContenido = { execute: jest.fn() };
  const actualizarContenido = { execute: jest.fn() };
  const eliminarContenido = { execute: jest.fn() };
  const crearRecurso = { execute: jest.fn() };
  const solicitarUrlSubida = { execute: jest.fn() };
  const listarModulos = { execute: jest.fn() };
  const reordenarRecursos = { execute: jest.fn() };
  const actualizarRecurso = { execute: jest.fn() };
  const eliminarRecurso = { execute: jest.fn() };
  const listarRecursos = { execute: jest.fn() };
  const asociarContenido = { execute: jest.fn() };
  const actualizarDisponibilidad = { execute: jest.fn() };
  const actualizarUnidadTemporal = { execute: jest.fn() };
  const eliminarAsociacionContenido = { execute: jest.fn() };
  const registrarPausa = { execute: jest.fn() };
  const consultarPausas = { execute: jest.fn() };
  const anularPausa = { execute: jest.fn() };
  const consultarCronogramaAsignado = { execute: jest.fn() };
  const eliminarUnidadTemporal = { execute: jest.fn() };
  const cronogramaCalendario = { execute: jest.fn() };
  const autenticar = (context: ExecutionContext): boolean => {
    const requestHttp = context.switchToHttp().getRequest<{
      autenticacion?: { usuario: { id_usuario: string } };
    }>();
    requestHttp.autenticacion = {
      usuario: { id_usuario: idAdministrador },
    };
    return true;
  };
  const permitir = { canActivate: jest.fn(autenticar) };
  const autorizarRol = { canActivate: jest.fn(() => true) };
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [CronogramaController],
      providers: [
        ...[
          CatologoContenitosUseCase,
          CrearCronogramaUseCase,
          ObtenerCronogramasUseCase,
          ObtenerUnidadesTemporalesUseCase,
          ConsultarPausasAdministraivasUseCase,
        ].map((provide) => ({ provide, useValue: { execute: jest.fn() } })),
        {
          provide: ActualizarRecursoContenidoUseCase,
          useValue: actualizarRecurso,
        },
        { provide: EliminarRecursoContenidoUseCase, useValue: eliminarRecurso },
        { provide: ListarRecursosContenidoUseCase, useValue: listarRecursos },
        {
          provide: CatologoContenitosUseCase,
          useValue: { execute: jest.fn() },
        },
        { provide: CrearCronogramaUseCase, useValue: { execute: jest.fn() } },
        {
          provide: ObtenerCronogramasUseCase,
          useValue: { execute: jest.fn() },
        },
        {
          provide: ObtenerUnidadesTemporalesUseCase,
          useValue: { execute: jest.fn() },
        },
        {
          provide: ConsultarPausasAdministraivasUseCase,
          useValue: { execute: jest.fn() },
        },
        {
          provide: CreacionUnidadTemporalUseCase,
          useValue: crearUnidadTemporal,
        },
        { provide: CrearContenidoUseCase, useValue: crearContenido },
        { provide: ActualizarContenidoUseCase, useValue: actualizarContenido },
        { provide: EliminarContenidoUseCase, useValue: eliminarContenido },
        { provide: CrearRecursoContenidoUseCase, useValue: crearRecurso },
        {
          provide: SolicitarUrlSubidaRecursoUseCase,
          useValue: solicitarUrlSubida,
        },
        { provide: ListarModulosDestinoUseCase, useValue: listarModulos },
        {
          provide: ReordenarRecursosContenidoUseCase,
          useValue: reordenarRecursos,
        },
        {
          provide: AsociarContenidoUnidadTemporalUseCase,
          useValue: asociarContenido,
        },
        {
          provide: ActualizarDisponibilidadContenidoUseCase,
          useValue: actualizarDisponibilidad,
        },
        {
          provide: ActualizarUnidadTemporalUseCase,
          useValue: actualizarUnidadTemporal,
        },
        {
          provide: EliminarAsociacionContenidoUnidadTemporalUseCase,
          useValue: eliminarAsociacionContenido,
        },
        {
          provide: RegistrarPausaAdministrativaUseCase,
          useValue: registrarPausa,
        },
        {
          provide: ConsultarPausasAdministrativasUsuarioUseCase,
          useValue: consultarPausas,
        },
        {
          provide: AnularPausaAdministrativaUseCase,
          useValue: anularPausa,
        },
        {
          provide: ConsultarCronogramaAsignadoParticipanteUseCase,
          useValue: consultarCronogramaAsignado,
        },
        {
          provide: EliminarUnidadTemporalUseCase,
          useValue: eliminarUnidadTemporal,
        },
        {
          provide: CronogramaCalendarioUseCase,
          useValue: cronogramaCalendario,
        },
      ],
    })
      .overrideGuard(SessionAuthGuard)
      .useValue(permitir)
      .overrideGuard(SessionScopeGuard)
      .useValue(permitir)
      .overrideGuard(CsrfSessionGuard)
      .useValue(permitir)
      .overrideGuard(RolesGuard)
      .useValue(autorizarRol)
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    permitir.canActivate.mockImplementation(autenticar);
    autorizarRol.canActivate.mockReturnValue(true);
  });

  afterAll(async () => {
    await app.close();
  });

  it('rechaza la asignación individual de cronograma: se hace por cohorte', async () => {
    await request(app.getHttpServer())
      .patch(`/cronograma/usuarios/${idContenido}/asignar-cronograma`)
      .send({ id_cronograma_nuevo: idContenido, interrumpir: true })
      .expect(409)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          statusCode: 409,
          codigo: 'ASIGNACION_POR_COHORTE',
          mensaje: expect.stringContaining('gestión de cohortes') as unknown,
        });
      });
  });

  it('crea contenido con el contrato público de RF-152', async () => {
    crearContenido.execute.mockResolvedValue({
      id_contenido: idContenido,
      mensaje: 'Contenido psicoeducativo creado correctamente.',
    });

    await request(app.getHttpServer())
      .post('/cronograma/contenidos')
      .send({
        nombre_contenido: '  Prevención de recaídas  ',
        tipo_contenido: TipoContenido.INFORMATIVO,
      })
      .expect(201)
      .expect({
        id_contenido: idContenido,
        mensaje: 'Contenido psicoeducativo creado correctamente.',
      });

    expect(crearContenido.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        nombre_contenido: 'Prevención de recaídas',
        tipo_contenido: TipoContenido.INFORMATIVO,
      }),
    );
  });

  it('edita texto con PATCH y valida el UUID del recurso', async () => {
    actualizarRecurso.execute.mockResolvedValue({
      id_recurso: idContenido,
      texto_contenido: 'Nuevo texto',
    });
    await request(app.getHttpServer())
      .patch(`/cronograma/recursos/${idContenido}`)
      .send({ texto_contenido: '  Nuevo texto  ' })
      .expect(200);
    expect(actualizarRecurso.execute).toHaveBeenCalledWith(
      idContenido,
      expect.objectContaining({ texto_contenido: 'Nuevo texto' }),
    );
    await request(app.getHttpServer())
      .patch('/cronograma/recursos/invalido')
      .send({ texto_contenido: 'Texto' })
      .expect(400);
  });

  it.each([
    { id_contenido: idContenido },
    { tipo_recurso: 'TEXTO' },
    { orden_bloque: 2 },
    { id_modulos: [] },
    { texto_contenido: null },
    { tamano_bytes: null },
  ])('rechaza campos inmutables y valores inválidos: %p', async (body) => {
    await request(app.getHttpServer())
      .patch(`/cronograma/recursos/${idContenido}`)
      .send(body)
      .expect(400);
    expect(actualizarRecurso.execute).not.toHaveBeenCalled();
  });

  it('devuelve 204 sin cuerpo al eliminar', async () => {
    eliminarRecurso.execute.mockResolvedValue(undefined);
    const respuesta = await request(app.getHttpServer())
      .delete(`/cronograma/recursos/${idContenido}`)
      .expect(204);
    expect(respuesta.text).toBe('');
    expect(eliminarRecurso.execute).toHaveBeenCalledWith(idContenido);
  });

  it('devuelve el detalle necesario para editar y una lista vacía para contenido sin recursos', async () => {
    listarRecursos.execute.mockResolvedValue([]);
    await request(app.getHttpServer())
      .get(`/cronograma/contenidos/${idContenido}/recursos`)
      .expect(200)
      .expect([]);
    expect(listarRecursos.execute).toHaveBeenCalledWith(idContenido);
  });

  it.each(['patch', 'delete'] as const)(
    'impide %s a un rol no autorizado',
    async (metodo) => {
      autorizarRol.canActivate.mockReturnValue(false);
      await request(app.getHttpServer())
        [metodo](`/cronograma/recursos/${idContenido}`)
        .send({ texto_contenido: 'Texto' })
        .expect(403);
      expect(actualizarRecurso.execute).not.toHaveBeenCalled();
      expect(eliminarRecurso.execute).not.toHaveBeenCalled();
    },
  );

  it('rechaza campos fuera del contrato antes de ejecutar el caso de uso', async () => {
    await request(app.getHttpServer())
      .post('/cronograma/contenidos')
      .send({
        nombre_contenido: 'Prevención',
        tipo_contenido: TipoContenido.INFORMATIVO,
        campo_no_permitido: 'dato',
      })
      .expect(400);

    expect(crearContenido.execute).not.toHaveBeenCalled();
  });

  it('retorna 403 cuando el rol no está autorizado', async () => {
    autorizarRol.canActivate.mockReturnValue(false);

    await request(app.getHttpServer())
      .post('/cronograma/contenidos')
      .send({
        nombre_contenido: 'Prevención',
        tipo_contenido: TipoContenido.INFORMATIVO,
      })
      .expect(403);

    expect(crearContenido.execute).not.toHaveBeenCalled();
  });

  it.each([
    ['patch', 'actualizar', actualizarContenido],
    ['delete', 'eliminar', eliminarContenido],
  ] as const)(
    'propaga HTTP 409 al intentar %s contenido de un cronograma activo',
    async (metodo, _operacion, useCase) => {
      useCase.execute.mockRejectedValue(
        new ContenidoCronogramaActivoException(),
      );
      const solicitud = request(app.getHttpServer())[metodo](
        `/cronograma/contenidos/${idContenido}`,
      );

      if (metodo === 'patch') {
        solicitud.send({ nombre_contenido: 'Nuevo nombre' });
      }

      await solicitud.expect(409).expect((respuesta) => {
        expect(respuesta.text).toContain(
          'No se puede modificar un contenido asociado a un cronograma activo.',
        );
      });
    },
  );

  it('registra una pausa y obtiene el administrador de la sesión', async () => {
    registrarPausa.execute.mockResolvedValue({
      id_pausa: '00000000-0000-4000-8000-000000000004',
      id_usuario: idUsuario,
      id_cronograma_usuario: '00000000-0000-4000-8000-000000000005',
      fecha_inicio_pausa: new Date('2026-09-10T12:00:00.000Z'),
      fecha_fin_pausa: new Date('2026-09-12T12:00:00.000Z'),
      motivo_pausa: 'Incapacidad médica',
      id_usuario_administrativo: idAdministrador,
      fecha_registro: new Date('2026-09-07T12:00:00.000Z'),
      estado_pausa: 'ACTIVA',
      mensaje: 'Pausa administrativa registrada correctamente.',
    });

    await request(app.getHttpServer())
      .post(`/cronograma/usuarios/${idUsuario}/pausas-administrativas`)
      .send({
        fecha_inicio_pausa: '2026-09-10T12:00:00.000Z',
        fecha_fin_pausa: '2026-09-12T12:00:00.000Z',
        motivo_pausa: '  Incapacidad médica  ',
      })
      .expect(201)
      .expect((respuesta) => {
        expect(respuesta.body).toMatchObject({
          id_usuario: idUsuario,
          id_usuario_administrativo: idAdministrador,
          estado_pausa: 'ACTIVA',
        });
      });

    expect(registrarPausa.execute).toHaveBeenCalledWith(
      idUsuario,
      idAdministrador,
      expect.objectContaining({
        fecha_inicio_pausa: new Date('2026-09-10T12:00:00.000Z'),
        fecha_fin_pausa: new Date('2026-09-12T12:00:00.000Z'),
        motivo_pausa: 'Incapacidad médica',
      }),
    );
  });

  it.each(['fecha_inicio_pausa', 'fecha_fin_pausa', 'motivo_pausa'] as const)(
    'retorna 400 cuando falta %s',
    async (campo) => {
      const body: Record<string, unknown> = {
        fecha_inicio_pausa: '2026-09-10T12:00:00.000Z',
        fecha_fin_pausa: '2026-09-12T12:00:00.000Z',
        motivo_pausa: 'Incapacidad médica',
      };
      delete body[campo];

      await request(app.getHttpServer())
        .post(`/cronograma/usuarios/${idUsuario}/pausas-administrativas`)
        .send(body)
        .expect(400);

      expect(registrarPausa.execute).not.toHaveBeenCalled();
    },
  );

  it('lista el historial incluyendo pausas activas, finalizadas y anuladas', async () => {
    consultarPausas.execute.mockResolvedValue([
      crearPausaResponse('ACTIVA'),
      crearPausaResponse('FINALIZADA'),
      crearPausaResponse('ANULADA'),
    ]);

    await request(app.getHttpServer())
      .get(`/cronograma/usuarios/${idUsuario}/pausas-administrativas`)
      .expect(200)
      .expect((respuesta) => {
        expect(respuesta.body).toEqual([
          expect.objectContaining({ estado_pausa: 'ACTIVA' }),
          expect.objectContaining({ estado_pausa: 'FINALIZADA' }),
          expect.objectContaining({ estado_pausa: 'ANULADA' }),
        ]);
      });

    expect(consultarPausas.execute).toHaveBeenCalledWith(idUsuario);
  });

  it('retorna 200 con lista vacía cuando el usuario no tiene pausas', async () => {
    consultarPausas.execute.mockResolvedValue([]);

    await request(app.getHttpServer())
      .get(`/cronograma/usuarios/${idUsuario}/pausas-administrativas`)
      .expect(200)
      .expect([]);
  });

  it('anula una pausa pasada sin exigir reglas temporales adicionales', async () => {
    anularPausa.execute.mockResolvedValue({
      ...crearPausaResponse('ANULADA'),
      mensaje: 'Pausa administrativa anulada correctamente.',
    });

    await request(app.getHttpServer())
      .patch(
        `/cronograma/usuarios/${idUsuario}/pausas-administrativas/${idPausa}/anular`,
      )
      .expect(200)
      .expect((respuesta) => {
        expect(respuesta.body).toMatchObject({
          id_pausa: idPausa,
          id_usuario: idUsuario,
          estado_pausa: 'ANULADA',
          mensaje: 'Pausa administrativa anulada correctamente.',
        });
      });

    expect(anularPausa.execute).toHaveBeenCalledWith(idUsuario, idPausa);
  });

  it('retorna 404 al anular una pausa inexistente o ajena al usuario', async () => {
    anularPausa.execute.mockRejectedValueOnce(
      new PausaAdministrativaNoEncontradaException(),
    );

    await request(app.getHttpServer())
      .patch(
        `/cronograma/usuarios/${idUsuario}/pausas-administrativas/${idPausa}/anular`,
      )
      .expect(404);
  });

  it.each([
    ['get', consultarPausas],
    ['patch', anularPausa],
  ] as const)(
    'retorna 403 al %s pausas sin permiso administrativo',
    async (metodo, useCase) => {
      autorizarRol.canActivate.mockReturnValue(false);
      const url =
        metodo === 'get'
          ? `/cronograma/usuarios/${idUsuario}/pausas-administrativas`
          : `/cronograma/usuarios/${idUsuario}/pausas-administrativas/${idPausa}/anular`;

      await request(app.getHttpServer())[metodo](url).expect(403);
      expect(useCase.execute).not.toHaveBeenCalled();
    },
  );

  it.each(['id_usuario_administrativo', 'id_cronograma_usuario'])(
    'rechaza el campo manipulable %s en el cuerpo',
    async (campo) => {
      await request(app.getHttpServer())
        .post(`/cronograma/usuarios/${idUsuario}/pausas-administrativas`)
        .send({
          fecha_inicio_pausa: '2026-09-10T12:00:00.000Z',
          fecha_fin_pausa: '2026-09-12T12:00:00.000Z',
          motivo_pausa: 'Incapacidad médica',
          [campo]: '00000000-0000-4000-8000-000000000099',
        })
        .expect(400);

      expect(registrarPausa.execute).not.toHaveBeenCalled();
    },
  );

  it.each([
    [PausaAdministrativaException.participanteNoEncontrado()],
    [PausaAdministrativaException.sinCronogramaAsignado()],
    [
      PausaAdministrativaException.cronogramaNoActivo(
        'Cohorte 2026-2',
        'INACTIVO',
      ),
    ],
    [PausaAdministrativaException.cronogramaSinUnidades('Cohorte 2026-2')],
    [
      PausaAdministrativaException.fechaInicioFueraRango(
        'Cohorte 2026-2',
        new Date('2027-02-01T05:00:00.000Z'),
        new Date('2027-05-30T05:00:00.000Z'),
      ),
    ],
    [
      PausaAdministrativaException.pausaSolapada({
        fechaInicio: new Date('2026-09-11T17:00:00.000Z'),
        fechaFin: new Date('2026-09-15T17:00:00.000Z'),
      }),
    ],
    [PausaAdministrativaException.fechasPausaInvalidas()],
    [PausaAdministrativaException.errorRegistro()],
  ])('propaga %p con el sobre { status, codigo, mensaje }', async (error) => {
    registrarPausa.execute.mockRejectedValueOnce(error);

    const respuesta = await request(app.getHttpServer())
      .post(`/cronograma/usuarios/${idUsuario}/pausas-administrativas`)
      .send({
        fecha_inicio_pausa: '2026-09-10T12:00:00.000Z',
        fecha_fin_pausa: '2026-09-12T12:00:00.000Z',
        motivo_pausa: 'Incapacidad médica',
      })
      .expect(error.getStatus());

    expect(respuesta.body).toEqual(error.getResponse());
    expect(Object.keys(respuesta.body as object).sort()).toEqual([
      'codigo',
      'mensaje',
      'status',
    ]);
  });

  it('expone el rango concreto en FECHA_INICIO_FUERA_RANGO', async () => {
    registrarPausa.execute.mockRejectedValueOnce(
      PausaAdministrativaException.fechaInicioFueraRango(
        'Cohorte 2027-1',
        new Date('2027-02-01T05:00:00.000Z'),
        new Date('2027-05-30T05:00:00.000Z'),
      ),
    );

    const respuesta = await request(app.getHttpServer())
      .post(`/cronograma/usuarios/${idUsuario}/pausas-administrativas`)
      .send({
        fecha_inicio_pausa: '2026-09-10T12:00:00.000Z',
        fecha_fin_pausa: '2026-09-12T12:00:00.000Z',
        motivo_pausa: 'Incapacidad médica',
      })
      .expect(422);

    expect((respuesta.body as { mensaje: string }).mensaje).toContain(
      'debe estar entre el 01/02/2027 y el 30/05/2027',
    );
  });

  describe('GET /cronograma/usuarios/:id_usuario/cronograma-asignado', () => {
    const url = `/cronograma/usuarios/${idUsuario}/cronograma-asignado`;
    const cronogramaAsignado = {
      tiene_cronograma: true,
      id_cronograma: '00000000-0000-4000-8000-000000000009',
      nombre_cronograma: 'Cohorte 2027-1',
      estado_cronograma: 'ACTIVO',
      fecha_inicio_usuario: '2027-02-01T05:00:00.000Z',
      fecha_fin_usuario: '2027-05-30T05:00:00.000Z',
      puede_registrar_pausa: true,
      motivo_no_disponible: null,
      mensaje_no_disponible: null,
    };

    it('retorna el cronograma asignado sin permitir caché', async () => {
      consultarCronogramaAsignado.execute.mockResolvedValue(cronogramaAsignado);

      const respuesta = await request(app.getHttpServer())
        .get(url)
        .expect(200)
        .expect('Cache-Control', 'no-store');

      expect(respuesta.body).toEqual(cronogramaAsignado);
      expect(consultarCronogramaAsignado.execute).toHaveBeenCalledWith(
        idUsuario,
      );
    });

    it('retorna 404 PARTICIPANTE_NO_ENCONTRADO con el sobre de error', async () => {
      consultarCronogramaAsignado.execute.mockRejectedValue(
        PausaAdministrativaException.participanteNoEncontrado(),
      );

      const respuesta = await request(app.getHttpServer()).get(url).expect(404);

      expect(respuesta.body).toEqual({
        status: 404,
        codigo: 'PARTICIPANTE_NO_ENCONTRADO',
        mensaje:
          'El participante seleccionado no existe o no es un estudiante.',
      });
    });

    it('retorna 403 sin consultar cuando falta el rol', async () => {
      autorizarRol.canActivate.mockReturnValue(false);

      await request(app.getHttpServer()).get(url).expect(403);

      expect(consultarCronogramaAsignado.execute).not.toHaveBeenCalled();
    });

    it('retorna 400 si el identificador no es un UUID', async () => {
      await request(app.getHttpServer())
        .get('/cronograma/usuarios/no-es-uuid/cronograma-asignado')
        .expect(400);

      expect(consultarCronogramaAsignado.execute).not.toHaveBeenCalled();
    });
  });

  it('retorna 403 sin ejecutar el caso de uso cuando falta permiso', async () => {
    autorizarRol.canActivate.mockReturnValue(false);

    await request(app.getHttpServer())
      .post(`/cronograma/usuarios/${idUsuario}/pausas-administrativas`)
      .send({
        fecha_inicio_pausa: '2026-09-10T12:00:00.000Z',
        fecha_fin_pausa: '2026-09-12T12:00:00.000Z',
        motivo_pausa: 'Incapacidad médica',
      })
      .expect(403);

    expect(registrarPausa.execute).not.toHaveBeenCalled();
  });

  function crearPausaResponse(estadoPausa: string) {
    return {
      id_pausa: idPausa,
      id_usuario: idUsuario,
      id_cronograma_usuario: '00000000-0000-4000-8000-000000000005',
      fecha_inicio_pausa: new Date('2026-08-01T12:00:00.000Z'),
      fecha_fin_pausa: new Date('2026-08-02T12:00:00.000Z'),
      motivo_pausa: 'Corrección administrativa',
      id_usuario_administrativo: idAdministrador,
      fecha_registro: new Date('2026-08-01T10:00:00.000Z'),
      estado_pausa: estadoPausa,
    };
  }
});
