import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { instalarFiltroGlobalDeBrisa } from '../../../../../test/support/excepciones-http';
import { RolesGuard } from '../../../../shared/presentation/guards/role-guard';
import { CaptchaPort } from '../../application/ports/captcha.port';
import { ConfiguracionCaptcha } from '../../application/ports/configuracion-captcha';
import { EmailService } from '../../application/ports/email';
import { PaseRegistroPort } from '../../application/ports/pase-registro.port';
import { RecoveryTokenGenerator } from '../../application/ports/passhwor-recovery-token-generator';
import { PasswordHasher } from '../../application/ports/password-hasher';
import { RecoveryCodeHasher } from '../../application/ports/recovery-code-hasher';
import { RegistroCompletadoPort } from '../../application/ports/registro-completado.port';
import { RegistroEstudiantePublisher } from '../../application/ports/registro-estudiante.publisher';
import { SessionCookieConfig } from '../../application/ports/session-cookie-config';
import { SessionService } from '../../application/services/sesion.service';
import { VerificacionCaptchaService } from '../../application/services/verificacion-captcha.service';
import { ActualizarContrasenaUseCase } from '../../application/use-cases/actualizar-contraseña.use-case';
import { BuscarUsuariosUseCase } from '../../application/use-cases/buscar-usuario.use-case';
import { CreacionAdministradorUseCase } from '../../application/use-cases/creacion-adimistrador.use-case';
import { CreacionUsuarioUseCase } from '../../application/use-cases/creacion-usuario.use-case';
import { ObtenerContenidoVigenteUseCase } from '../../application/use-cases/obtener-contenido-vigente.use-case';
import { RecuperacionUseCase } from '../../application/use-cases/recuperacion-contrasena.use-case';
import { VerificarRegistroUseCase } from '../../application/use-cases/verificar-registro.use-case';
import { ConsentimientosRepository } from '../../domain/repositories/consetimientos.repository';
import { RecuperacionRepository } from '../../domain/repositories/recuperacion.repository';
import { UsuarioRepository } from '../../domain/repositories/user.repository';
import { HmacPaseRegistro } from '../../infrastructure/security/hmac-pase-registro';
import { CsrfSessionGuard } from '../guards/csrf-session.guard';
import { SessionAuthGuard } from '../guards/session-auth.guard';
import { SessionScopeGuard } from '../guards/session-scope.guard';
import { MotivoConsumo } from '../../domain/enums/motivo-consumo-enum';
import { NivelAcademico } from '../../domain/enums/nivel-academico-enum';
import { UsuariosController } from './usuarios.controller';

describe('Captcha en registro y recuperación (HTTP)', () => {
  let app: INestApplication;
  let base: string;
  let activo = true;
  const verificar = jest.fn<Promise<boolean>, [string, string, AbortSignal]>();
  const buscarPorCorreo = jest.fn();
  const ejecutarSolicitud = jest.fn();
  const hash = jest.fn();
  const crearUsuario = jest.fn();

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [UsuariosController],
      providers: [
        VerificacionCaptchaService,
        VerificarRegistroUseCase,
        CreacionUsuarioUseCase,
        RecuperacionUseCase,
        { provide: CaptchaPort, useValue: { verificar } },
        { provide: ConfiguracionCaptcha, useValue: { activo: () => activo } },
        { provide: PaseRegistroPort, useValue: new HmacPaseRegistro('s') },
        {
          provide: UsuarioRepository,
          useValue: { buscarPorCorreo, crear: crearUsuario },
        },
        { provide: RecuperacionRepository, useValue: { ejecutarSolicitud } },
        { provide: PasswordHasher, useValue: { hash } },
        {
          provide: ConsentimientosRepository,
          useValue: {
            obtenerIdConsitimientoVigente: () => Promise.resolve('c-1'),
          },
        },
        {
          provide: SessionService,
          useValue: {
            crearSesion: () =>
              Promise.resolve({
                tokenSesion: 'sesion',
                csrfToken: 'csrf',
                sesion: {},
              }),
          },
        },
        {
          provide: SessionCookieConfig,
          useValue: {
            obtenerNombreCookie: () => 'brisa_sesion',
            obtenerOpcionesCookie: () => ({ httpOnly: true }),
          },
        },
        {
          provide: RegistroCompletadoPort,
          useValue: { avisarRegistroCompletado: () => Promise.resolve() },
        },
        {
          provide: RegistroEstudiantePublisher,
          useValue: { publicar: () => Promise.resolve() },
        },
        ...[
          ActualizarContrasenaUseCase,
          BuscarUsuariosUseCase,
          CreacionAdministradorUseCase,
          ObtenerContenidoVigenteUseCase,
          RecoveryTokenGenerator,
          EmailService,
          RecoveryCodeHasher,
        ].map((provide) => ({ provide, useValue: {} })),
      ],
    })
      .overrideGuard(SessionAuthGuard)
      .useValue({})
      .overrideGuard(SessionScopeGuard)
      .useValue({})
      .overrideGuard(RolesGuard)
      .useValue({})
      .overrideGuard(CsrfSessionGuard)
      .useValue({})
      .compile();
    app = modulo.createNestApplication({ logger: false });
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    instalarFiltroGlobalDeBrisa(app);
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();
  });

  afterAll(() => app.close());

  beforeEach(() => {
    jest.clearAllMocks();
    activo = true;
    verificar.mockResolvedValue(true);
    buscarPorCorreo.mockResolvedValue(null);
  });

  const post = async (ruta: string, cuerpo: object) => {
    const respuesta = await fetch(`${base}/usuarios${ruta}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
    return {
      status: respuesta.status,
      cache: respuesta.headers.get('cache-control'),
      cookie: respuesta.headers.get('set-cookie'),
      body: (await respuesta.json()) as Record<string, string>,
    };
  };

  const cuenta = (extra: object = {}) => ({
    correoElectronico: 'ana@example.com',
    contrasena: 'Clave123!',
    fechaNacimiento: '2000-01-01',
    ciudad: 'Neiva',
    entidad_educativa: 'USCO',
    programa_academico: 'Ingeniería',
    semestre: 5,
    nivelAcademico: NivelAcademico.PREGRADO,
    fechaInicioConsumo: '2024-01-01',
    fechaUltimoConsumo: '2026-01-01',
    motivoInicioConsumo: MotivoConsumo.CURIOSIDAD,
    frecuenciaConsumo: 3,
    ...extra,
  });

  it('entrega un pase con un captcha válido, sin caché', async () => {
    const r = await post('/registro/verificacion', {
      correoElectronico: ' ANA@Example.com ',
      captchaToken: 't',
    });
    expect(r.status).toBe(200);
    expect(r.cache).toBe('no-store');
    expect(typeof r.body.paseRegistro).toBe('string');
    expect(buscarPorCorreo).toHaveBeenCalledWith('ana@example.com');
  });

  it('sin captcha responde 422 antes de consultar el correo', async () => {
    const r = await post('/registro/verificacion', {
      correoElectronico: 'ana@example.com',
    });
    expect(r).toMatchObject({
      status: 422,
      body: { codigo: 'CAPTCHA_INVALIDO' },
    });
    expect(buscarPorCorreo).not.toHaveBeenCalled();
  });

  it('con el proveedor caído responde 503', async () => {
    verificar.mockRejectedValue(new Error('red'));
    const r = await post('/registro/verificacion', {
      correoElectronico: 'ana@example.com',
      captchaToken: 't',
    });
    expect(r).toMatchObject({
      status: 503,
      body: { codigo: 'CAPTCHA_NO_DISPONIBLE' },
    });
  });

  it('avisa del correo duplicado con 409 y el mensaje del RF-01', async () => {
    buscarPorCorreo.mockResolvedValue({});
    const r = await post('/registro/verificacion', {
      correoElectronico: 'ana@example.com',
      captchaToken: 't',
    });
    expect(r).toMatchObject({
      status: 409,
      body: {
        codigo: 'CORREO_DUPLICADO',
        message:
          'La dirección de correo ingresada ya se encuentra registrada. Por favor, utilice una dirección diferente o inicie sesión si ya tiene una cuenta.',
      },
    });
  });

  it('crea la cuenta con el pase que entregó la verificación', async () => {
    const { body } = await post('/registro/verificacion', {
      correoElectronico: 'ana@example.com',
      captchaToken: 't',
    });
    const r = await post(
      '/crear/estudiante',
      cuenta({ paseRegistro: body.paseRegistro }),
    );
    expect(r).toMatchObject({
      status: 201,
      body: { correo_electronico: 'ana@example.com' },
    });
    expect(r.cookie).toContain('brisa_sesion=sesion');
    expect(crearUsuario).toHaveBeenCalledTimes(1);
    // El captcha se resuelve una sola vez, en la verificación.
    expect(verificar).toHaveBeenCalledTimes(1);
  });

  it.each([undefined, 'inventado'])(
    'no crea la cuenta sin un pase válido (%p)',
    async (paseRegistro) => {
      const r = await post('/crear/estudiante', cuenta({ paseRegistro }));
      expect(r).toMatchObject({
        status: 422,
        body: {
          codigo: 'PASE_REGISTRO_INVALIDO',
          message: 'La verificación venció. Vuelva a iniciar el registro.',
        },
      });
      expect(hash).not.toHaveBeenCalled();
      expect(buscarPorCorreo).not.toHaveBeenCalled();
    },
  );

  it('la recuperación valida el captcha antes de límites y cuenta', async () => {
    verificar.mockResolvedValue(false);
    const r = await post('/envio-codigo-recuperacion', {
      correoElectronico: 'ana@example.com',
      captchaToken: 't',
    });
    expect(r).toMatchObject({
      status: 422,
      body: { codigo: 'CAPTCHA_INVALIDO' },
    });
    expect(ejecutarSolicitud).not.toHaveBeenCalled();
  });

  it('con el captcha apagado la recuperación no pide token', async () => {
    activo = false;
    ejecutarSolicitud.mockResolvedValue(null);
    const r = await post('/envio-codigo-recuperacion', {
      correoElectronico: 'ana@example.com',
    });
    expect(r.status).toBe(202);
    expect(verificar).not.toHaveBeenCalled();
  });
});
