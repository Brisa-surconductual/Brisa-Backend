import {
  type ExecutionContext,
  type INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { instalarFiltroGlobalDeBrisa } from '../../../../../../test/support/excepciones-http';
import { RolesGuard } from '../../../../../shared/presentation/guards/role-guard';
import { CsrfTokenInvalidoException } from '../../../../usuarios/domain/exeption/csrf-token-invalido.exception';
import { CsrfSessionGuard } from '../../../../usuarios/presentation/guards/csrf-session.guard';
import { SessionAuthGuard } from '../../../../usuarios/presentation/guards/session-auth.guard';
import { SessionScopeGuard } from '../../../../usuarios/presentation/guards/session-scope.guard';
import { CambiarModalidadAccesoUseCase } from '../../../application/use-cases/acceso-individual/cambiar-modalidad-acceso.use-case';
import { ConsultarModalidadAccesoUseCase } from '../../../application/use-cases/acceso-individual/consultar-modalidad-acceso.use-case';
import { ConfiguracionAccesoIndividualController } from './configuracion-acceso-individual.controller';

const RUTA = '/admin/configuracion/acceso-individual';
const ID_USUARIO = '00000000-0000-4000-8000-0000000000ad';

/** SessionAuthGuard simulado: sin x-test-role no hay sesión (401). */
const autenticar = (c: ExecutionContext): boolean => {
  const req = c.switchToHttp().getRequest<{
    headers: Record<string, string>;
    autenticacion?: unknown;
  }>();
  const rol = req.headers['x-test-role'];
  if (!rol) throw new UnauthorizedException();
  req.autenticacion = {
    usuario: { id_usuario: ID_USUARIO, rol },
    sesion: {
      id_sesion: '00000000-0000-4000-8000-0000000a0701',
      alcance_sesion: 'COMPLETA',
    },
  };
  return true;
};

const csrf = (c: ExecutionContext): boolean => {
  const { headers } = c
    .switchToHttp()
    .getRequest<{ headers: Record<string, string> }>();
  if (!headers['x-csrf-token']) throw new CsrfTokenInvalidoException();
  return true;
};

describe('Modalidad de acceso individual RF-04 (HTTP)', () => {
  let app: INestApplication<App>;
  const consultar = jest.fn();
  const cambiar = jest.fn();

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [ConfiguracionAccesoIndividualController],
      providers: [
        RolesGuard,
        SessionScopeGuard,
        {
          provide: ConsultarModalidadAccesoUseCase,
          useValue: { execute: consultar },
        },
        {
          provide: CambiarModalidadAccesoUseCase,
          useValue: { execute: cambiar },
        },
      ],
    })
      .overrideGuard(SessionAuthGuard)
      .useValue({ canActivate: autenticar })
      .overrideGuard(CsrfSessionGuard)
      .useValue({ canActivate: csrf })
      .compile();
    app = modulo.createNestApplication();
    instalarFiltroGlobalDeBrisa(app);
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
  });

  afterAll(() => app.close());

  beforeEach(() => {
    consultar.mockReset().mockResolvedValue({
      modalidad: 'ABIERTA',
      fecha_actualizacion: '2026-12-10T05:00:00.000Z',
      actualizado_por: null,
    });
    cambiar.mockReset().mockResolvedValue({
      modalidad: 'ABIERTA',
      modalidad_anterior: 'ABIERTA',
      cambio: false,
      fecha_actualizacion: '2026-12-10T05:00:00.000Z',
    });
  });

  const servidor = () => request(app.getHttpServer());
  const cambiarComo = (rol: string, cuerpo: object) =>
    servidor()
      .put(RUTA)
      .set('x-test-role', rol)
      .set('x-csrf-token', 'token')
      .send(cuerpo);

  it.each(['ADMINISTRATIVO', 'COORDINADOR_PSI'])(
    'GET 200 para %s, sin caché',
    async (rol) => {
      const { body, headers } = (await servidor()
        .get(RUTA)
        .set('x-test-role', rol)
        .expect(200)) as { body: unknown; headers: Record<string, string> };
      expect(body).toEqual({
        modalidad: 'ABIERTA',
        fecha_actualizacion: '2026-12-10T05:00:00.000Z',
        actualizado_por: null,
      });
      expect(headers['cache-control']).toBe('no-store');
    },
  );

  it('GET 401 sin sesión y 403 al ESTUDIANTE', async () => {
    await servidor().get(RUTA).expect(401);
    await servidor().get(RUTA).set('x-test-role', 'ESTUDIANTE').expect(403);
    expect(consultar).not.toHaveBeenCalled();
  });

  it('PUT 200 al coordinador, también sin cambio', async () => {
    const { body } = (await cambiarComo('COORDINADOR_PSI', {
      modalidad: 'ABIERTA',
    }).expect(200)) as { body: unknown };
    expect(body).toMatchObject({ cambio: false });
    expect(cambiar).toHaveBeenCalledWith(
      expect.objectContaining({ idUsuario: ID_USUARIO }),
      'ABIERTA',
    );
  });

  it.each([{}, { modalidad: 'CERRADA' }, { modalidad: 'ABIERTA', otro: 1 }])(
    'PUT 400 PARAMETRO_INVALIDO con %j',
    async (cuerpo) => {
      const { body } = (await cambiarComo('COORDINADOR_PSI', cuerpo).expect(
        400,
      )) as { body: unknown };
      expect(body).toMatchObject({ codigo: 'PARAMETRO_INVALIDO' });
      expect(cambiar).not.toHaveBeenCalled();
    },
  );

  it('PUT 403 trae codigo y conserva los campos anteriores', async () => {
    const cuerpo = { modalidad: 'POR_PERMISO' };
    const porRol = await cambiarComo('ADMINISTRATIVO', cuerpo).expect(403);
    expect(porRol.body).toEqual({
      status: 403,
      codigo: 'SIN_PERMISO_CAMBIAR_MODALIDAD',
      mensaje: 'Solo la coordinación de psicología puede cambiar la modalidad.',
      statusCode: 403,
      error: 'Forbidden',
      message: 'No tienes permisos para realizar esta acción.',
    });
    const sinCsrf = await servidor()
      .put(RUTA)
      .set('x-test-role', 'COORDINADOR_PSI')
      .send(cuerpo)
      .expect(403);
    expect(sinCsrf.body).toMatchObject({
      status: 403,
      codigo: 'CSRF_TOKEN_INVALIDO',
      statusCode: 403,
    });
  });

  it('PUT 403 al ADMINISTRATIVO y sin CSRF; 401 sin sesión', async () => {
    const cuerpo = { modalidad: 'POR_PERMISO' };
    await cambiarComo('ADMINISTRATIVO', cuerpo).expect(403);
    await servidor()
      .put(RUTA)
      .set('x-test-role', 'COORDINADOR_PSI')
      .send(cuerpo)
      .expect(403);
    await servidor().put(RUTA).send(cuerpo).expect(401);
    expect(cambiar).not.toHaveBeenCalled();
  });
});
