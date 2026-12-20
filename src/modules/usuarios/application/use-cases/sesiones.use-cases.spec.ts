import { rechazoHttp } from '../../../../../test/support/excepciones-http';
import { Usuario } from '../../domain/entities/usuarios.entity';
import { EstadoCuenta } from '../../domain/enums/estado-cuenta';
import { EstadoRegistro } from '../../domain/enums/estado-registro.enum';
import { MotivoCierre } from '../../domain/enums/motivo-cierre-enum';
import { Rol } from '../../domain/enums/rol.enum';
import { AlcanceSesion } from '../../domain/enums/alcance-sesion.enum';
import { CorreoElectronico } from '../../domain/value-objects/correo_electronico.vo';
import { UsuarioRepository } from '../../domain/repositories/user.repository';
import { ConsentimientosRepository } from '../../domain/repositories/consetimientos.repository';
import { SesionRepository } from '../../domain/repositories/sesion.repository';
import { PasswordHasher } from '../ports/password-hasher';
import { SessionConfig } from '../ports/session-config';
import { SessionTokenGenerator } from '../ports/session-token-generator';
import { SessionTokenHasher } from '../ports/session-token-hasher';
import { EstadoAplicacionDto } from '../dto/registrar-actividad-sesion.dto-request';
import { IniciarSesionUseCase } from './iniciar-sesion.use-case';
import { CerrarSesionUseCase } from './cerrar-sesion.use-case';
import { RegistrarActividadSesionUseCase } from './registrar-actividad-sesion.use-case';
import { ExpirarSesionesUseCase } from './expirar-sesiones.use-case';
import { RenovarCsrfSesionUseCase } from './renovar-csrf-sesion.use-case';
import { VerificacionCaptchaService } from '../services/verificacion-captcha.service';
import { EstadoRegistroSesionService } from '../services/estado-registro-sesion.service';
import { IntentoAutenticacionTransaccion } from '../../domain/repositories/intentos-autenticacion.repository';
import {
  LIMITES_INTENTOS_AUTENTICACION,
  PoliticaIntentosAutenticacion,
} from '../../domain/policies/intentos-autenticacion.policy';

type MockDe<T> = {
  [K in keyof T]: T[K] extends (...args: infer P) => infer R
    ? jest.Mock<R, P>
    : T[K];
};

function mockFuncion<T extends (...args: never[]) => unknown>() {
  return jest.fn<ReturnType<T>, Parameters<T>>();
}

describe('Casos de uso de sesiones PWA', () => {
  let usuarioRepository: MockDe<UsuarioRepository>;
  let sesionRepository: MockDe<SesionRepository>;
  let passwordHasher: MockDe<PasswordHasher>;
  let sessionConfig: MockDe<SessionConfig>;
  let tokenGenerator: MockDe<SessionTokenGenerator>;
  let tokenHasher: MockDe<SessionTokenHasher>;
  let consentimientos: MockDe<ConsentimientosRepository>;
  const ahoraIntento = new Date('2026-12-19T00:00:00Z');
  let intento: MockDe<IntentoAutenticacionTransaccion>;
  const verificarCaptcha = jest.fn<
    Promise<boolean>,
    [string, string, AbortSignal]
  >();
  const ip = '192.0.2.1';

  beforeEach(() => {
    usuarioRepository = {
      crear: mockFuncion<UsuarioRepository['crear']>(),
      buscarPorCorreo: mockFuncion<UsuarioRepository['buscarPorCorreo']>(),
      buscarPorId: mockFuncion<UsuarioRepository['buscarPorId']>(),
      actualizar: mockFuncion<UsuarioRepository['actualizar']>(),
      crearAdministrador:
        mockFuncion<UsuarioRepository['crearAdministrador']>(),
      buscarPorTermino: mockFuncion<UsuarioRepository['buscarPorTermino']>(),
      actualizarConsentimientoYEstado:
        mockFuncion<UsuarioRepository['actualizarConsentimientoYEstado']>(),
    };
    sesionRepository = {
      crear: mockFuncion<SesionRepository['crear']>(),
      buscarActivaPorTokenHash:
        mockFuncion<SesionRepository['buscarActivaPorTokenHash']>(),
      cerrarActiva: mockFuncion<SesionRepository['cerrarActiva']>(),
      registrarActividad: mockFuncion<SesionRepository['registrarActividad']>(),
      actualizarCsrfToken:
        mockFuncion<SesionRepository['actualizarCsrfToken']>(),
      expirarPorInactividad:
        mockFuncion<SesionRepository['expirarPorInactividad']>(),
      expirarPorSegundoPlano:
        mockFuncion<SesionRepository['expirarPorSegundoPlano']>(),
    };
    passwordHasher = {
      hash: mockFuncion<PasswordHasher['hash']>(),
      compare: mockFuncion<PasswordHasher['compare']>(),
    };
    sessionConfig = {
      obtenerLimiteInactividadMinutos:
        mockFuncion<
          SessionConfig['obtenerLimiteInactividadMinutos']
        >().mockReturnValue(15),
      obtenerLimiteSegundoPlanoMinutos:
        mockFuncion<
          SessionConfig['obtenerLimiteSegundoPlanoMinutos']
        >().mockReturnValue(10),
    };
    tokenGenerator = {
      generarToken: mockFuncion<SessionTokenGenerator['generarToken']>()
        .mockReturnValueOnce('token-sesion')
        .mockReturnValueOnce('token-csrf'),
    };
    tokenHasher = {
      hash: jest.fn((token: string) => Promise.resolve(`hash-${token}`)),
      compare: mockFuncion<SessionTokenHasher['compare']>(),
    };
    consentimientos = {
      buscarPorId: mockFuncion<ConsentimientosRepository['buscarPorId']>(),
      findVigentes: mockFuncion<ConsentimientosRepository['findVigentes']>(),
      obtenerIdConsitimientoVigente: mockFuncion<
        ConsentimientosRepository['obtenerIdConsitimientoVigente']
      >().mockResolvedValue('00000000-0000-4000-8000-000000000002'),
    };
    verificarCaptcha.mockReset();
    verificarCaptcha.mockResolvedValue(true);
    intento = {
      ahora: ahoraIntento,
      correo: null,
      ip: null,
      obtenerAhora:
        mockFuncion<
          IntentoAutenticacionTransaccion['obtenerAhora']
        >().mockResolvedValue(ahoraIntento),
      buscarUsuario:
        mockFuncion<IntentoAutenticacionTransaccion['buscarUsuario']>(),
      obtenerConsentimientoVigente:
        consentimientos.obtenerIdConsitimientoVigente,
      crearSesion: sesionRepository.crear,
      registrarFallos:
        mockFuncion<IntentoAutenticacionTransaccion['registrarFallos']>(),
      reiniciarCorreo:
        mockFuncion<IntentoAutenticacionTransaccion['reiniciarCorreo']>(),
    };
  });

  describe('IniciarSesionUseCase', () => {
    it('crea una sesión limitada con hashes y sin exponer el token de sesión', async () => {
      usuarioRepository.buscarPorCorreo.mockResolvedValue(
        crearUsuario(EstadoRegistro.PENDIENTE_CONSENTIMIENTO),
      );
      passwordHasher.compare.mockResolvedValue(true);
      const useCase = crearCasoInicio();

      const resultado = await useCase.execute(
        {
          correoElectronico: '  USUARIO@EXAMPLE.COM ',
          contrasena: 'Segura1!',
        },
        ip,
      );

      expect(resultado.tokenSesion).toBe('token-sesion');
      expect(resultado.respuesta.alcance).toBe(AlcanceSesion.LIMITADA);
      expect(resultado.respuesta.csrfToken).toBe('token-csrf');
      expect(resultado.respuesta).not.toHaveProperty('idSesion');
      expect(sesionRepository.crear).toHaveBeenCalledWith(
        expect.objectContaining({
          token_hash: 'hash-token-sesion',
          csrf_token_hash: 'hash-token-csrf',
          alcance_sesion: AlcanceSesion.LIMITADA,
          activa: true,
        }),
      );
    });

    it('crea una sesión completa para un registro finalizado', async () => {
      usuarioRepository.buscarPorCorreo.mockResolvedValue(
        crearUsuario(EstadoRegistro.REGISTRO_COMPLETO),
      );
      passwordHasher.compare.mockResolvedValue(true);

      const resultado = await crearCasoInicio().execute(
        {
          correoElectronico: 'usuario@example.com',
          contrasena: 'Segura1!',
        },
        ip,
      );

      expect(resultado.respuesta.alcance).toBe(AlcanceSesion.COMPLETA);
      expect(resultado.respuesta.siguienteAccion).toBe('INGRESAR');
      expect(intento.reiniciarCorreo).toHaveBeenCalledTimes(1);
    });

    it('no crea sesión cuando la contraseña es incorrecta', async () => {
      usuarioRepository.buscarPorCorreo.mockResolvedValue(
        crearUsuario(EstadoRegistro.REGISTRO_COMPLETO),
      );
      passwordHasher.compare.mockResolvedValue(false);

      await expect(
        rechazoHttp(
          crearCasoInicio().execute(
            {
              correoElectronico: 'usuario@example.com',
              contrasena: 'incorrecta',
            },
            ip,
          ),
        ),
      ).rejects.toMatchObject({ status: 401 });
      expect(sesionRepository.crear).not.toHaveBeenCalled();
    });

    it('realiza una comparación bcrypt aunque el correo no exista', async () => {
      usuarioRepository.buscarPorCorreo.mockResolvedValue(null);
      passwordHasher.compare.mockResolvedValue(false);

      await expect(
        rechazoHttp(
          crearCasoInicio().execute(
            {
              correoElectronico: 'inexistente@example.com',
              contrasena: 'Segura1!',
            },
            ip,
          ),
        ),
      ).rejects.toMatchObject({ status: 401 });
      expect(passwordHasher.compare).toHaveBeenCalledWith(
        'Segura1!',
        expect.stringMatching(/^\$2b\$12\$/),
      );
    });

    it('devuelve captcha_requerido al alcanzar el tercer fallo', async () => {
      intento.correo = {
        fallos: 2,
        inicioVentana: ahoraIntento,
        pausaHasta: null,
      };
      usuarioRepository.buscarPorCorreo.mockResolvedValue(null);
      passwordHasher.compare.mockResolvedValue(false);
      await expect(
        crearCasoInicio().execute(
          {
            correoElectronico: 'usuario@example.com',
            contrasena: 'incorrecta',
          },
          ip,
        ),
      ).rejects.toMatchObject({ captchaRequerido: true });
      expect(intento.registrarFallos).toHaveBeenCalledWith(
        { fallos: 3, inicioVentana: ahoraIntento, pausaHasta: null },
        { fallos: 1, inicioVentana: ahoraIntento, pausaHasta: null },
      );
    });

    it.each(['correo', 'ip'] as const)(
      'exige captcha por %s antes de consultar la cuenta',
      async (tipo) => {
        intento[tipo] = {
          fallos: tipo === 'correo' ? 3 : 10,
          inicioVentana: ahoraIntento,
          pausaHasta: null,
        };
        await expect(
          crearCasoInicio().execute(
            {
              correoElectronico: 'usuario@example.com',
              contrasena: 'incorrecta',
            },
            ip,
          ),
        ).rejects.toMatchObject({ codigo: 'CAPTCHA_REQUERIDO' });
        expect(usuarioRepository.buscarPorCorreo).not.toHaveBeenCalled();
        expect(passwordHasher.compare).not.toHaveBeenCalled();
        expect(intento.registrarFallos).not.toHaveBeenCalled();
      },
    );

    it('rechaza captcha inválido sin autenticar ni aumentar los fallos', async () => {
      intento.correo = {
        fallos: 3,
        inicioVentana: ahoraIntento,
        pausaHasta: null,
      };
      verificarCaptcha.mockResolvedValue(false);
      await expect(
        crearCasoInicio().execute(
          {
            correoElectronico: 'usuario@example.com',
            contrasena: 'incorrecta',
            captchaToken: 'token',
          },
          ip,
        ),
      ).rejects.toMatchObject({ codigo: 'CAPTCHA_INVALIDO' });
      expect(passwordHasher.compare).not.toHaveBeenCalled();
      expect(intento.registrarFallos).not.toHaveBeenCalled();
    });

    it('rechaza un proveedor que no responde en tres segundos', async () => {
      jest.useFakeTimers();
      try {
        intento.correo = {
          fallos: 3,
          inicioVentana: ahoraIntento,
          pausaHasta: null,
        };
        verificarCaptcha.mockImplementation(() => new Promise(() => undefined));
        const operacion = crearCasoInicio().execute(
          {
            correoElectronico: 'usuario@example.com',
            contrasena: 'incorrecta',
            captchaToken: 'token',
          },
          ip,
        );
        const afirmacion = expect(operacion).rejects.toMatchObject({
          codigo: 'CAPTCHA_NO_DISPONIBLE',
        });
        await jest.advanceTimersByTimeAsync(3000);
        await afirmacion;
        expect(verificarCaptcha.mock.calls[0][2].aborted).toBe(true);
        expect(passwordHasher.compare).not.toHaveBeenCalled();
        expect(intento.registrarFallos).not.toHaveBeenCalled();
      } finally {
        jest.useRealTimers();
      }
    });

    it('durante la pausa no valida captcha, contraseña ni prolonga la pausa', async () => {
      intento.correo = {
        fallos: 8,
        inicioVentana: ahoraIntento,
        pausaHasta: new Date(ahoraIntento.getTime() + 33_000),
      };
      await expect(
        crearCasoInicio().execute(
          {
            correoElectronico: 'usuario@example.com',
            contrasena: 'Segura1!',
            captchaToken: 'token',
          },
          ip,
        ),
      ).rejects.toMatchObject({
        codigo: 'DEMASIADOS_INTENTOS',
        reintentarEnSegundos: 33,
      });
      expect(verificarCaptcha).not.toHaveBeenCalled();
      expect(passwordHasher.compare).not.toHaveBeenCalled();
      expect(intento.registrarFallos).not.toHaveBeenCalled();
    });
  });

  describe('CerrarSesionUseCase', () => {
    it('invalida la sesión identificada por el guard', async () => {
      sesionRepository.cerrarActiva.mockResolvedValue(true);
      const useCase = new CerrarSesionUseCase(sesionRepository);

      const respuesta = await useCase.execute('sesion-id');

      expect(respuesta.mensaje).toContain('cerró correctamente');
      expect(sesionRepository.cerrarActiva).toHaveBeenCalledWith(
        'sesion-id',
        expect.any(Date),
        MotivoCierre.VOLUNTARIO,
      );
    });

    it('rechaza una carrera donde la sesión ya fue cerrada', async () => {
      sesionRepository.cerrarActiva.mockResolvedValue(false);

      await expect(
        rechazoHttp(
          new CerrarSesionUseCase(sesionRepository).execute('sesion-id'),
        ),
      ).rejects.toMatchObject({ status: 401 });
    });
  });

  describe('RegistrarActividadSesionUseCase', () => {
    it('registra segundo plano sin recibir idSesion en el DTO', async () => {
      sesionRepository.registrarActividad.mockResolvedValue(true);
      const useCase = new RegistrarActividadSesionUseCase(sesionRepository);

      const respuesta = await useCase.execute('sesion-id', {
        estadoAplicacion: EstadoAplicacionDto.SEGUNDO_PLANO,
      });

      expect(respuesta.estadoAplicacion).toBe('SEGUNDO_PLANO');
      expect(respuesta).not.toHaveProperty('idSesion');
    });
  });

  describe('RenovarCsrfSesionUseCase', () => {
    it('rota el CSRF y persiste solamente su hash', async () => {
      tokenGenerator.generarToken.mockReset().mockReturnValue('csrf-renovado');
      sesionRepository.actualizarCsrfToken.mockResolvedValue(true);
      const useCase = new RenovarCsrfSesionUseCase(
        sesionRepository,
        tokenGenerator,
        tokenHasher,
      );

      await expect(useCase.execute('sesion-id')).resolves.toBe('csrf-renovado');
      expect(sesionRepository.actualizarCsrfToken).toHaveBeenCalledWith(
        'sesion-id',
        'hash-csrf-renovado',
      );
    });
  });

  describe('ExpirarSesionesUseCase', () => {
    it('expira por separado inactividad y segundo plano', async () => {
      sesionRepository.expirarPorInactividad.mockResolvedValue(2);
      sesionRepository.expirarPorSegundoPlano.mockResolvedValue(1);
      const ahora = new Date('2026-08-03T15:00:00.000Z');
      const resultado = await new ExpirarSesionesUseCase(
        sesionRepository,
        sessionConfig,
      ).execute(ahora);

      expect(resultado).toEqual({ inactividad: 2, segundoPlano: 1 });
      expect(sesionRepository.expirarPorInactividad).toHaveBeenCalledWith(
        new Date('2026-08-03T14:45:00.000Z'),
        ahora,
      );
    });
  });

  function crearCasoInicio(): IniciarSesionUseCase {
    return new IniciarSesionUseCase(
      {
        ejecutar: (correo, _ip, accion) =>
          accion({
            ...intento,
            buscarUsuario: () => usuarioRepository.buscarPorCorreo(correo),
          }),
        limpiarVencidos: jest.fn(),
      },
      new PoliticaIntentosAutenticacion(LIMITES_INTENTOS_AUTENTICACION),
      new VerificacionCaptchaService(
        { verificar: verificarCaptcha },
        { activo: () => true },
      ),
      passwordHasher,
      sessionConfig,
      tokenGenerator,
      tokenHasher,
      new EstadoRegistroSesionService(consentimientos),
    );
  }
});

function crearUsuario(estadoRegistro: EstadoRegistro): Usuario {
  return new Usuario(
    '00000000-0000-4000-8000-000000000001',
    new CorreoElectronico('usuario@example.com'),
    'hash-seguro',
    Rol.ESTUDIANTE,
    estadoRegistro,
    EstadoCuenta.ACTIVA,
    new Date('2026-08-01T00:00:00.000Z'),
    new Date('2026-08-01T00:00:00.000Z'),
    true,
    true,
    '00000000-0000-4000-8000-000000000002',
  );
}
