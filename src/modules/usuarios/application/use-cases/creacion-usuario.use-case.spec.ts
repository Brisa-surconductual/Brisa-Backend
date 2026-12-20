import { rechazoHttp } from '../../../../../test/support/excepciones-http';
import { Logger } from '@nestjs/common';
import { RegistroEstudiantePublisher } from '../ports/registro-estudiante.publisher';
import { Sesion } from '../../domain/entities/sesiones.entity';
import { AlcanceSesion } from '../../domain/enums/alcance-sesion.enum';
import { MotivoConsumo } from '../../domain/enums/motivo-consumo-enum';
import { NivelAcademico } from '../../domain/enums/nivel-academico-enum';
import { ConsentimientosRepository } from '../../domain/repositories/consetimientos.repository';
import { UsuarioRepository } from '../../domain/repositories/user.repository';
import { PasswordHasher } from '../ports/password-hasher';
import { SessionService } from '../services/sesion.service';
import { CreacionUsuarioUseCase } from './creacion-usuario.use-case';
import { RegistroCompletadoPort } from '../ports/registro-completado.port';
import { idEventoRegistro } from '../services/id-evento-registro';
import { EstadoRegistro } from '../../domain/enums/estado-registro.enum';

type BoundMock<T> = {
  [K in keyof T]: T[K] extends (...args: infer A) => infer R
    ? jest.Mock<R, A>
    : T[K];
};

function mockMethod<T extends (...args: never[]) => unknown>() {
  return jest.fn<ReturnType<T>, Parameters<T>>();
}

describe('CreacionUsuarioUseCase - mayoría de edad', () => {
  const registroPublisher: BoundMock<RegistroEstudiantePublisher> = {
    publicar: mockMethod<RegistroEstudiantePublisher['publicar']>(),
  };
  const registroCompletado: BoundMock<RegistroCompletadoPort> = {
    avisarRegistroCompletado:
      mockMethod<RegistroCompletadoPort['avisarRegistroCompletado']>(),
  };
  let usuarioRepository: BoundMock<UsuarioRepository>;
  let passwordHasher: BoundMock<PasswordHasher>;
  let consentimientosRepository: BoundMock<ConsentimientosRepository>;
  let sessionService: Pick<BoundMock<SessionService>, 'crearSesion'>;

  beforeEach(() => {
    registroPublisher.publicar.mockReset();
    registroCompletado.avisarRegistroCompletado.mockReset();
    registroCompletado.avisarRegistroCompletado.mockResolvedValue({
      recibido: true,
    });
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-08-28T12:00:00.000Z'));

    usuarioRepository = {
      crear: mockMethod<UsuarioRepository['crear']>(),
      buscarPorCorreo: mockMethod<UsuarioRepository['buscarPorCorreo']>(),
      buscarPorId: mockMethod<UsuarioRepository['buscarPorId']>(),
      actualizar: mockMethod<UsuarioRepository['actualizar']>(),
      crearAdministrador: mockMethod<UsuarioRepository['crearAdministrador']>(),
      buscarPorTermino: mockMethod<UsuarioRepository['buscarPorTermino']>(),
      actualizarConsentimientoYEstado:
        mockMethod<UsuarioRepository['actualizarConsentimientoYEstado']>(),
    };
    passwordHasher = {
      hash: mockMethod<PasswordHasher['hash']>(),
      compare: mockMethod<PasswordHasher['compare']>(),
    };
    consentimientosRepository = {
      buscarPorId: mockMethod<ConsentimientosRepository['buscarPorId']>(),
      findVigentes: mockMethod<ConsentimientosRepository['findVigentes']>(),
      obtenerIdConsitimientoVigente:
        mockMethod<
          ConsentimientosRepository['obtenerIdConsitimientoVigente']
        >(),
    };
    sessionService = {
      crearSesion: mockMethod<SessionService['crearSesion']>(),
    };
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('detiene el registro de un menor antes de ejecutar efectos externos', async () => {
    const casoUso = new CreacionUsuarioUseCase(
      usuarioRepository,
      passwordHasher,
      consentimientosRepository,
      sessionService as unknown as SessionService,
      registroPublisher,
      registroCompletado,
      { activo: () => false },
      { emitir: jest.fn(), esValido: jest.fn() },
    );

    await expect(
      rechazoHttp(
        casoUso.execute(crearDto(new Date('2008-08-29T00:00:00.000Z'))),
      ),
    ).rejects.toMatchObject({ status: 400 });

    expect(passwordHasher.hash).not.toHaveBeenCalled();
    expect(usuarioRepository.buscarPorCorreo).not.toHaveBeenCalled();
    expect(
      consentimientosRepository.obtenerIdConsitimientoVigente,
    ).not.toHaveBeenCalled();
    expect(sessionService.crearSesion).not.toHaveBeenCalled();
    expect(usuarioRepository.crear).not.toHaveBeenCalled();
    expect(registroPublisher.publicar).not.toHaveBeenCalled();
    expect(registroCompletado.avisarRegistroCompletado).not.toHaveBeenCalled();
  });

  it('persiste el flujo completo de un adulto con la fecha normalizada', async () => {
    prepararRegistroValido();

    const casoUso = new CreacionUsuarioUseCase(
      usuarioRepository,
      passwordHasher,
      consentimientosRepository,
      sessionService as unknown as SessionService,
      registroPublisher,
      registroCompletado,
      { activo: () => false },
      { emitir: jest.fn(), esValido: jest.fn() },
    );

    await casoUso.execute(crearDto(new Date('2008-08-28T18:45:00.000Z')));

    expect(sessionService.crearSesion).toHaveBeenCalledWith(
      expect.any(String),
      AlcanceSesion.COMPLETA,
    );
    expect(usuarioRepository.crear).toHaveBeenCalledTimes(1);

    expect(registroPublisher.publicar).toHaveBeenCalledTimes(1);
    expect(usuarioRepository.crear.mock.invocationCallOrder[0]).toBeLessThan(
      registroPublisher.publicar.mock.invocationCallOrder[0],
    );
    const [usuario, lineaBase, sesion] = usuarioRepository.crear.mock.calls[0];
    expect(usuario.estadoRegistro).toBe(EstadoRegistro.REGISTRO_COMPLETO);
    expect(registroCompletado.avisarRegistroCompletado).toHaveBeenCalledTimes(
      1,
    );
    expect(registroCompletado.avisarRegistroCompletado).toHaveBeenCalledWith({
      id_evento_registro: idEventoRegistro(usuario.id_usuario),
      id_usuario_estudiante: usuario.id_usuario,
      fecha_registro_completo: usuario.fechaRegistro.toISOString(),
    });
    expect(usuarioRepository.crear.mock.invocationCallOrder[0]).toBeLessThan(
      registroCompletado.avisarRegistroCompletado.mock.invocationCallOrder[0],
    );
    expect(registroPublisher.publicar).toHaveBeenCalledWith(usuario.id_usuario);
    expect(lineaBase.id_usuario).toBe(usuario.id_usuario);
    expect(sesion.id_usuario).toBe(usuario.id_usuario);
    expect(lineaBase.fechaNacimiento).toEqual(
      new Date('2008-08-28T00:00:00.000Z'),
    );
  });

  it('un fallo guardando el registro no emite el aviso ni el evento de asignación', async () => {
    prepararRegistroValido();
    usuarioRepository.crear.mockRejectedValue(
      new Error('fallo de persistencia'),
    );
    await expect(
      casoUso().execute(crearDto(new Date('2000-08-28'))),
    ).rejects.toThrow('fallo de persistencia');
    expect(registroCompletado.avisarRegistroCompletado).not.toHaveBeenCalled();
    expect(registroPublisher.publicar).not.toHaveBeenCalled();
  });

  it('si falla M07, conserva el resultado completo y publica la inicialización de Cronograma', async () => {
    prepararRegistroValido();
    const bitacora = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    registroCompletado.avisarRegistroCompletado.mockRejectedValue(
      new Error('M07 no disponible'),
    );
    try {
      const resultado = await casoUso().execute(
        crearDto(new Date('2000-08-28')),
      );
      expect(resultado.respuesta.estado_registro).toBe(
        EstadoRegistro.REGISTRO_COMPLETO,
      );
      expect(usuarioRepository.crear).toHaveBeenCalledTimes(1);
      expect(registroCompletado.avisarRegistroCompletado).toHaveBeenCalledTimes(
        1,
      );
      expect(registroPublisher.publicar).toHaveBeenCalledTimes(1);
      expect(bitacora).toHaveBeenCalledWith(
        expect.objectContaining({
          mensaje: 'No fue posible avisar a M07 del registro completado.',
          id_evento_registro: expect.any(String) as unknown,
          error: 'Error',
        }),
      );
    } finally {
      bitacora.mockRestore();
    }
  });

  it('si M07 no responde, el registro continúa a los 5 segundos', async () => {
    prepararRegistroValido();
    const bitacora = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    registroCompletado.avisarRegistroCompletado.mockReturnValue(
      new Promise(() => undefined),
    );
    try {
      let terminado = false;
      const registro = casoUso()
        .execute(crearDto(new Date('2000-08-28')))
        .then((resultado) => {
          terminado = true;
          return resultado;
        });

      await jest.advanceTimersByTimeAsync(4_999);
      expect(terminado).toBe(false);
      await jest.advanceTimersByTimeAsync(1);
      expect(terminado).toBe(true);

      await expect(registro).resolves.toMatchObject({
        respuesta: { estado_registro: EstadoRegistro.REGISTRO_COMPLETO },
      });
      expect(registroPublisher.publicar).toHaveBeenCalledTimes(1);
      expect(bitacora).toHaveBeenCalledWith(
        expect.objectContaining({
          mensaje: 'M07 no respondió a tiempo al aviso de registro completado.',
          espera_ms: 5_000,
        }),
      );
    } finally {
      bitacora.mockRestore();
    }
  });

  it('registra el fallo de M07 aunque llegue después del límite', async () => {
    prepararRegistroValido();
    const bitacora = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    let fallar: (error: Error) => void = () => undefined;
    registroCompletado.avisarRegistroCompletado.mockReturnValue(
      new Promise((_, reject) => {
        fallar = reject;
      }),
    );
    try {
      const registro = casoUso().execute(crearDto(new Date('2000-08-28')));
      await jest.advanceTimersByTimeAsync(5_000);
      await registro;

      fallar(new TypeError('tarde'));
      await jest.advanceTimersByTimeAsync(0);

      expect(bitacora).toHaveBeenCalledWith(
        expect.objectContaining({
          mensaje: 'No fue posible avisar a M07 del registro completado.',
          error: 'TypeError',
        }),
      );
    } finally {
      bitacora.mockRestore();
    }
  });

  function casoUso() {
    return new CreacionUsuarioUseCase(
      usuarioRepository,
      passwordHasher,
      consentimientosRepository,
      sessionService as unknown as SessionService,
      registroPublisher,
      registroCompletado,
      { activo: () => false },
      { emitir: jest.fn(), esValido: jest.fn() },
    );
  }

  function prepararRegistroValido() {
    passwordHasher.hash.mockResolvedValue('hash-seguro');
    usuarioRepository.buscarPorCorreo.mockResolvedValue(null);
    usuarioRepository.crear.mockResolvedValue(undefined);
    consentimientosRepository.obtenerIdConsitimientoVigente.mockResolvedValue(
      '00000000-0000-4000-8000-000000000010',
    );
    sessionService.crearSesion.mockImplementation((idUsuario) =>
      Promise.resolve({
        sesion: Sesion.iniciar(
          idUsuario,
          'hash-token-sesion',
          'hash-token-csrf',
          AlcanceSesion.COMPLETA,
          15,
        ),
        tokenSesion: 'token-sesion',
        csrfToken: 'token-csrf',
      }),
    );
  }

  function crearDto(fechaNacimiento: Date) {
    return {
      correoElectronico: 'estudiante@example.com',
      contrasena: 'Segura123!',
      fechaNacimiento,
      ciudad: 'Bogotá',
      entidad_educativa: 'Universidad de prueba',
      programa_academico: 'Ingeniería de Sistemas',
      semestre: 5,
      nivelAcademico: NivelAcademico.PREGRADO,
      fechaInicioConsumo: new Date('2025-01-01T00:00:00.000Z'),
      fechaUltimoConsumo: new Date('2026-01-01T00:00:00.000Z'),
      motivoInicioConsumo: MotivoConsumo.CURIOSIDAD,
      frecuenciaConsumo: 2,
    };
  }
});
