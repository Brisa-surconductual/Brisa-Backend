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
import { ActualizarPreferenciaNotificacionesUseCase } from '../../application/use-cases/actualizar-preferencia-notificaciones.use-case';
import { ConsultarPreferenciaNotificacionesUseCase } from '../../application/use-cases/consultar-preferencia-notificaciones.use-case';
import { PersistenciaPreferenciaNoDisponibleException } from '../../domain/repositories/preferencia-notificaciones.repository';
import { PreferenciaNotificacionesController } from './preferencia-notificaciones.controller';

const ruta = '/notificaciones/preferencia';
const usuarioSesion = '3d60816b-945b-4f85-91d3-5bfa1656e111';

jest.setTimeout(30_000);

describe('Preferencia de notificaciones (RF-96)', () => {
  let app: INestApplication<Server>;
  const consultar = jest.fn();
  const actualizar = jest.fn();
  let rol: Rol = Rol.ESTUDIANTE;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [PreferenciaNotificacionesController],
      providers: [
        SessionAuthGuard,
        {
          provide: ConsultarPreferenciaNotificacionesUseCase,
          useValue: { execute: consultar },
        },
        {
          provide: ActualizarPreferenciaNotificacionesUseCase,
          useValue: { execute: actualizar },
        },
        {
          provide: SesionRepository,
          useValue: {
            buscarActivaPorTokenHash: (token: string) => ({
              id_sesion: token,
              id_usuario: usuarioSesion,
              csrf_token_hash: 'csrf-fixture',
              obtenerMotivoExpiracion: () => null,
            }),
            registrarActividad: () => true,
          },
        },
        {
          provide: UsuarioRepository,
          useValue: {
            buscarPorId: () => ({ rol, estadoCuenta: EstadoCuenta.ACTIVA }),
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
            hash: (t: string) => t,
            compare: (t: string, h: string) => t === h,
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
    rol = Rol.ESTUDIANTE;
    consultar.mockResolvedValue({ activas: true, actualizadoEn: null });
  });
  afterAll(async () => {
    await app?.close();
  });

  const csrf = (r: request.Test) =>
    r.set('Cookie', 'sid=s').set('X-CSRF-Token', 'csrf-fixture');
  const put = (cuerpo: unknown) =>
    csrf(request(app.getHttpServer()).put(ruta)).send(cuerpo as object);

  it('GET: sin cambios previos responde activas y sin fecha, sin caché', async () => {
    const r = await request(app.getHttpServer())
      .get(ruta)
      .set('Cookie', 'sid=s');
    expect(r.status).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body).toEqual({ activas: true, actualizado_en: null });
    expect(consultar).toHaveBeenCalledWith(usuarioSesion);
  });

  it.each([Rol.ESTUDIANTE, Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI])(
    'PUT: %s apaga la suya y recibe cuántas canceló',
    async (r) => {
      rol = r;
      actualizar.mockResolvedValue({
        activas: false,
        actualizadoEn: new Date('2026-12-18T15:00:00Z'),
        canceladas: 2,
      });
      const res = await put({ activas: false });
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body).toEqual({
        activas: false,
        actualizado_en: '2026-12-18T15:00:00.000Z',
        canceladas: 2,
      });
      expect(actualizar).toHaveBeenCalledWith(usuarioSesion, false);
    },
  );

  it('PUT: el usuario sale de la sesión, no del cuerpo', async () => {
    expect((await put({ activas: true, id_usuario: 'otro' })).status).toBe(400);
    expect(actualizar).not.toHaveBeenCalled();
  });

  it.each([{}, { activas: 'false' }, { activas: null }, { activas: 0 }])(
    'PUT: rechaza un cuerpo inválido %j',
    async (cuerpo) => {
      expect((await put(cuerpo)).status).toBe(400);
      expect(actualizar).not.toHaveBeenCalled();
    },
  );

  it('PUT: exige CSRF y sesión', async () => {
    expect(
      (
        await request(app.getHttpServer())
          .put(ruta)
          .set('Cookie', 'sid=s')
          .send({ activas: false })
      ).status,
    ).toBe(403);
    expect(
      (await request(app.getHttpServer()).put(ruta).send({ activas: false }))
        .status,
    ).toBe(401);
    expect(actualizar).not.toHaveBeenCalled();
  });

  it('responde 503 con su código si la persistencia falla', async () => {
    actualizar.mockRejectedValue(
      new PersistenciaPreferenciaNoDisponibleException(new Error('bd')),
    );
    const r = await put({ activas: false });
    expect(r.status).toBe(503);
    expect((r.body as { codigo: string }).codigo).toBe(
      'PREFERENCIA_NOTIFICACIONES_NO_DISPONIBLE',
    );
  });
});
