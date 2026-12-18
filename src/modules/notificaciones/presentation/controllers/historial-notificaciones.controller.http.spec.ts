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
import { ConsultarHistorialPropioUseCase } from '../../application/use-cases/consultar-historial-propio.use-case';
import { MarcarNotificacionLeidaUseCase } from '../../application/use-cases/marcar-notificacion-leida.use-case';
import { NotificacionNoEncontradaException } from '../../application/exceptions/notificacion-no-encontrada.exception';
import { HistorialNotificacionesController } from './historial-notificaciones.controller';

const ruta = '/notificaciones/historial';
const usuarioSesion = '3d60816b-945b-4f85-91d3-5bfa1656e111';
const idNotificacion = '7a1d8f4e-2b0c-4c8e-9a43-0d6f5b1e2c01';

jest.setTimeout(30_000);

describe('Historial de notificaciones (RF-95)', () => {
  let app: INestApplication<Server>;
  const consultar = jest.fn();
  const marcar = jest.fn();
  let rol: Rol = Rol.ESTUDIANTE;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [HistorialNotificacionesController],
      providers: [
        SessionAuthGuard,
        {
          provide: ConsultarHistorialPropioUseCase,
          useValue: { execute: consultar },
        },
        {
          provide: MarcarNotificacionLeidaUseCase,
          useValue: { execute: marcar },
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
    consultar.mockResolvedValue({ items: [], total: 0 });
  });
  afterAll(async () => {
    await app?.close();
  });

  const get = (q = '') =>
    request(app.getHttpServer())
      .get(ruta + q)
      .set('Cookie', 'sid=s');

  it('lista solo los avisos del usuario de la sesión, sin caché', async () => {
    const r = await get();
    expect(r.status).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body).toEqual({ items: [], total: 0, offset: 0, limit: 20 });
    expect(consultar).toHaveBeenCalledWith(usuarioSesion, 20, 0);
  });

  it('el equipo también lee solo lo suyo', async () => {
    rol = Rol.COORDINADOR_PSI;
    expect((await get('?limit=5&offset=10')).status).toBe(200);
    expect(consultar).toHaveBeenCalledWith(usuarioSesion, 5, 10);
  });

  it('rechaza pedir el historial de otro usuario', async () => {
    const r = await get('?id_usuario=otro');
    expect(r.status).toBe(400);
    expect(consultar).not.toHaveBeenCalled();
  });

  it('valida la paginación', async () => {
    expect((await get('?limit=500')).status).toBe(400);
    expect((await get('?offset=-1')).status).toBe(400);
  });

  it('exige sesión', async () => {
    expect((await request(app.getHttpServer()).get(ruta)).status).toBe(401);
  });

  it('marca leída con CSRF y responde sin datos internos', async () => {
    marcar.mockResolvedValue({
      idNotificacion,
      idUsuario: usuarioSesion,
      tipoMensaje: 'NUEVO_ESTUDIANTE',
      texto: 'Un nuevo estudiante completó su registro.',
      idEvento: 'secreto',
      evento: 'REGISTRO_COMPLETADO',
      destino: null,
      estadoEntrega: 'GENERADA',
      creadoEn: new Date('2026-12-14T20:00:00Z'),
      leidaEn: new Date('2026-12-14T21:00:00Z'),
    });
    const r = await request(app.getHttpServer())
      .post(`${ruta}/${idNotificacion}/leida`)
      .set('Cookie', 'sid=s')
      .set('X-CSRF-Token', 'csrf-fixture');
    expect(r.status).toBe(200);
    expect((r.body as { leida_en: string }).leida_en).toBe(
      '2026-12-14T21:00:00.000Z',
    );
    expect(JSON.stringify(r.body)).not.toContain('secreto');
    expect(r.body).not.toHaveProperty('id_usuario');
    expect(marcar).toHaveBeenCalledWith(usuarioSesion, idNotificacion);
  });

  it('marcar leída sin CSRF, con id inválido o ajena falla', async () => {
    const base = () =>
      request(app.getHttpServer())
        .post(`${ruta}/${idNotificacion}/leida`)
        .set('Cookie', 'sid=s');
    expect((await base()).status).toBe(403);

    expect(
      (
        await request(app.getHttpServer())
          .post(`${ruta}/no-es-uuid/leida`)
          .set('Cookie', 'sid=s')
          .set('X-CSRF-Token', 'csrf-fixture')
      ).status,
    ).toBe(400);

    marcar.mockRejectedValue(new NotificacionNoEncontradaException());
    const r = await base().set('X-CSRF-Token', 'csrf-fixture');
    expect(r.status).toBe(404);
    expect((r.body as { codigo: string }).codigo).toBe(
      'HISTORIAL_NOTIFICACION_NO_ENCONTRADA',
    );
  });
});
