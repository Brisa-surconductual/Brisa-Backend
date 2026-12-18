import { instalarFiltroGlobalDeBrisa } from '../../../../../test/support/excepciones-http';
import { type INestApplication, Logger, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import type { Server } from 'node:http';
import request from 'supertest';
import { SessionConfig } from '../../../usuarios/application/ports/session-config';
import { SessionCookieConfig } from '../../../usuarios/application/ports/session-cookie-config';
import { SessionTokenHasher } from '../../../usuarios/application/ports/session-token-hasher';
import { EstadoCuenta } from '../../../usuarios/domain/enums/estado-cuenta';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import { SesionRepository } from '../../../usuarios/domain/repositories/sesion.repository';
import { UsuarioRepository } from '../../../usuarios/domain/repositories/user.repository';
import { SessionAuthGuard } from '../../../usuarios/presentation/guards/session-auth.guard';
import { ConfiguracionPush } from '../../application/ports/configuracion-push';
import { EnviarNotificacionPushUseCase } from '../../application/use-cases/enviar-notificacion-push.use-case';
import {
  EliminarSuscripcionPushUseCase,
  RegistrarSuscripcionPushUseCase,
  VerificarSuscripcionPushUseCase,
} from '../../application/use-cases/gestionar-suscripciones-push.use-case';
import { SuscripcionesPushRepository } from '../../domain/repositories/suscripciones-push.repository';
import { SuscripcionesPushController } from './suscripciones-push.controller';

const ruta = '/notificaciones';
const estudiante = '3d60816b-945b-4f85-91d3-5bfa1656e111';
const endpoint = 'https://fcm.googleapis.com/fcm/send/abc';
const cuerpoValido = {
  endpoint,
  expirationTime: null,
  keys: { p256dh: 'clave-p256dh', auth: 'clave-auth' },
};

jest.setTimeout(30_000);

describe('Suscripciones push (RF-94)', () => {
  let app: INestApplication<Server>;
  const guardar = jest.fn();
  const eliminarDeUsuario = jest.fn();
  const verificar = jest.fn();
  const enviar = jest.fn();
  let rutaPrueba = false;
  let rolSesion: Rol = Rol.ESTUDIANTE;

  const post = (sufijo: string, rol = 'estudiante') =>
    request(app.getHttpServer())
      .post(ruta + sufijo)
      .set('Cookie', 'sid=' + rol)
      .set('X-CSRF-Token', 'csrf-fixture');

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [SuscripcionesPushController],
      providers: [
        RegistrarSuscripcionPushUseCase,
        EliminarSuscripcionPushUseCase,
        VerificarSuscripcionPushUseCase,
        SessionAuthGuard,
        {
          provide: SuscripcionesPushRepository,
          useValue: { guardar, eliminarDeUsuario, verificar },
        },
        {
          provide: EnviarNotificacionPushUseCase,
          useValue: { execute: enviar },
        },
        {
          provide: ConfiguracionPush,
          useValue: { rutaPruebaHabilitada: () => rutaPrueba },
        },
        {
          provide: SesionRepository,
          useValue: {
            buscarActivaPorTokenHash: (token: string) => ({
              id_sesion: token,
              id_usuario: estudiante,
              csrf_token_hash: 'csrf-fixture',
              obtenerMotivoExpiracion: () => null,
            }),
            registrarActividad: () => true,
          },
        },
        {
          provide: UsuarioRepository,
          useValue: {
            buscarPorId: () => ({
              rol: rolSesion,
              estadoCuenta: EstadoCuenta.ACTIVA,
            }),
          },
        },
        {
          provide: SessionConfig,
          useValue: { obtenerLimiteSegundoPlanoMinutos: () => 15 },
        },
        {
          provide: SessionCookieConfig,
          useValue: { obtenerNombreCookie: () => 'sid' },
        },
        {
          provide: SessionTokenHasher,
          useValue: {
            hash: (token: string) => token,
            compare: (token: string, hash: string) => token === hash,
          },
        },
      ],
    }).compile();
    modulo.useLogger(false);
    Logger.overrideLogger(false);
    app = modulo.createNestApplication<INestApplication<Server>>();
    instalarFiltroGlobalDeBrisa(app);
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.listen(0, '127.0.0.1');
  });

  beforeEach(() => {
    jest.resetAllMocks();
    rutaPrueba = false;
    rolSesion = Rol.ESTUDIANTE;
    guardar.mockResolvedValue(undefined);
    eliminarDeUsuario.mockResolvedValue(undefined);
    verificar.mockResolvedValue(true);
  });
  afterAll(async () => {
    await app?.close();
  });

  it('registra la suscripción del usuario de la sesión', async () => {
    const respuesta = await post('/suscripciones')
      .set('User-Agent', 'Prueba/1.0')
      .send(cuerpoValido)
      .expect(200);
    expect(respuesta.body).toEqual({ suscrita: true });
    expect(guardar).toHaveBeenCalledWith({
      idUsuario: estudiante,
      endpoint,
      p256dh: 'clave-p256dh',
      auth: 'clave-auth',
      agenteUsuario: 'Prueba/1.0',
    });
  });

  it('al renovar elimina el endpoint anterior', async () => {
    await post('/suscripciones')
      .send({
        ...cuerpoValido,
        endpoint_anterior: 'https://fcm.googleapis.com/fcm/send/viejo',
      })
      .expect(200);
    expect(eliminarDeUsuario).toHaveBeenCalledWith(
      estudiante,
      'https://fcm.googleapis.com/fcm/send/viejo',
    );
  });

  it('rechaza endpoints de servidores no push y cuerpos inválidos', async () => {
    await post('/suscripciones')
      .send({ ...cuerpoValido, endpoint: 'https://169.254.169.254/x' })
      .expect(400);
    await post('/suscripciones').send({ endpoint }).expect(400);
    await post('/suscripciones')
      .send({ ...cuerpoValido, extra: 'no permitido' })
      .expect(400);
    expect(guardar).not.toHaveBeenCalled();
  });

  it('verifica si el dispositivo sigue suscrito', async () => {
    verificar.mockResolvedValue(false);
    const respuesta = await post('/suscripciones/verificar')
      .send({ endpoint })
      .expect(200);
    expect(respuesta.body).toEqual({ suscrita: false });
    expect(verificar).toHaveBeenCalledWith(estudiante, endpoint);
  });

  it('da de baja la suscripción solo del usuario de la sesión', async () => {
    await post('/suscripciones/baja').send({ endpoint }).expect(204);
    expect(eliminarDeUsuario).toHaveBeenCalledWith(estudiante, endpoint);
  });

  it('exige sesión y CSRF', async () => {
    await request(app.getHttpServer())
      .post(ruta + '/suscripciones')
      .send(cuerpoValido)
      .expect(401);
    await request(app.getHttpServer())
      .post(ruta + '/suscripciones')
      .set('Cookie', 'sid=estudiante')
      .send(cuerpoValido)
      .expect(403);
    expect(guardar).not.toHaveBeenCalled();
  });

  it('la ruta de prueba responde 404 si está deshabilitada', async () => {
    const respuesta = await post('/prueba').expect(404);
    expect(respuesta.body).toMatchObject({
      codigo: 'NOTIFICACIONES_RUTA_NO_DISPONIBLE',
    });
    expect(enviar).not.toHaveBeenCalled();
  });

  it('la ruta de prueba envía al propio usuario cuando está habilitada', async () => {
    rutaPrueba = true;
    enviar.mockResolvedValue({ estado: 'ENTREGADA', intentos: 1 });
    const respuesta = await post('/prueba').expect(200);
    expect(respuesta.body).toMatchObject({ estado: 'ENTREGADA' });
    expect(enviar).toHaveBeenCalledWith(
      expect.objectContaining({ idUsuario: estudiante, ttlSegundos: 300 }),
    );
  });

  it.each([Rol.ESTUDIANTE, Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI])(
    'RF-94: %s registra, verifica y da de baja su dispositivo',
    async (rol) => {
      rolSesion = rol;
      await post('/suscripciones').send(cuerpoValido).expect(200);
      await post('/suscripciones/verificar').send({ endpoint }).expect(200);
      await post('/suscripciones/baja').send({ endpoint }).expect(204);
      expect(guardar).toHaveBeenCalledWith(
        expect.objectContaining({ idUsuario: estudiante, endpoint }),
      );
      expect(verificar).toHaveBeenCalledWith(estudiante, endpoint);
      expect(eliminarDeUsuario).toHaveBeenCalledWith(estudiante, endpoint);
    },
  );

  it.each([Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI])(
    'RF-94: la ruta de prueba envía al propio %s cuando está habilitada',
    async (rol) => {
      rolSesion = rol;
      rutaPrueba = true;
      enviar.mockResolvedValue({ estado: 'ENTREGADA', intentos: 1 });
      await post('/prueba').expect(200);
      expect(enviar).toHaveBeenCalledWith(
        expect.objectContaining({ idUsuario: estudiante }),
      );
    },
  );

  it('RF-94: el cuerpo no puede traer un id_usuario ajeno', async () => {
    rolSesion = Rol.ADMINISTRATIVO;
    await post('/suscripciones')
      .send({ ...cuerpoValido, id_usuario: 'otro-usuario' })
      .expect(400);
    expect(guardar).not.toHaveBeenCalled();
  });
});
