import {
  ForbiddenException,
  type CanActivate,
  type ExecutionContext,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { RolesGuard } from '../../../shared/presentation/guards/role-guard';
import { SesionNoActivaException } from '../../usuarios/domain/exeption/sesion-no-activa.exception';
import { SessionAuthGuard } from '../../usuarios/presentation/guards/session-auth.guard';
import { CierreNoEncontradoException } from '../domain/exceptions/cierre-no-encontrado.exception';
import { SessionScopeGuard } from '../../usuarios/presentation/guards/session-scope.guard';
import { ConsultarUltimoCierreUseCase } from '../application/use-cases/progreso/consultar-ultimo-cierre.use-case';
import { CierresController } from './cierres.controller';

const contrato = {
  id_unidad_temporal: 'u1',
  nombre_unidad: 'Unidad 1',
  orden_unidad: 1,
  fecha_cierre: '2026-12-20T15:00:00.000Z',
  puntaje: 96,
  causa: null,
  nivel: 'CONSOLIDADO',
  sin_participacion: false,
  retroalimentacion: {
    mensaje: 'Mensaje',
    version_plantilla: 1,
    provisional: true,
  },
  logros: [
    {
      codigo: 'LOG-05',
      nombre: 'Nivel más alto',
      descripcion: 'Tu progreso llegó al nivel más alto.',
    },
  ],
};

describe('GET /seguimiento/me/cierres/ultimo', () => {
  let app: INestApplication;
  const execute = jest.fn();
  let sesion: 'valida' | 'sin-sesion' | 'sin-rol' = 'valida';

  const autenticacion: CanActivate = {
    canActivate: (contexto: ExecutionContext) => {
      if (sesion === 'sin-sesion') throw new SesionNoActivaException();
      contexto
        .switchToHttp()
        .getRequest<{ autenticacion: unknown }>().autenticacion = {
        usuario: { id_usuario: 'usuario-de-sesion' },
      };
      return true;
    },
  };
  const rol: CanActivate = {
    canActivate: () => {
      if (sesion === 'sin-rol') throw new ForbiddenException();
      return true;
    },
  };

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [CierresController],
      providers: [
        { provide: ConsultarUltimoCierreUseCase, useValue: { execute } },
      ],
    })
      .overrideGuard(SessionAuthGuard)
      .useValue(autenticacion)
      .overrideGuard(SessionScopeGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue(rol)
      .compile();
    app = modulo.createNestApplication();
    await app.init();
  });

  beforeEach(() => {
    sesion = 'valida';
    execute.mockReset().mockResolvedValue(contrato);
  });

  afterAll(() => app.close());

  it('200 con el contrato, sin caché, y consulta solo al usuario de la sesión', async () => {
    const res = await request(app.getHttpServer())
      .get('/seguimiento/me/cierres/ultimo')
      .query({ id_usuario: 'otro-usuario' })
      .expect(200);
    expect(res.body).toEqual(contrato);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(execute).toHaveBeenCalledWith('usuario-de-sesion');
  });

  it('401 NO_AUTENTICADO sin sesión activa', async () => {
    sesion = 'sin-sesion';
    const res = await request(app.getHttpServer())
      .get('/seguimiento/me/cierres/ultimo')
      .expect(401);
    expect(res.body).toMatchObject({ status: 401, codigo: 'NO_AUTENTICADO' });
    expect(execute).not.toHaveBeenCalled();
  });

  it('403 ROL_NO_PERMITIDO si no es estudiante con sesión completa', async () => {
    sesion = 'sin-rol';
    const res = await request(app.getHttpServer())
      .get('/seguimiento/me/cierres/ultimo')
      .expect(403);
    expect(res.body).toMatchObject({ status: 403, codigo: 'ROL_NO_PERMITIDO' });
    expect(execute).not.toHaveBeenCalled();
  });

  it('404 CIERRE_NO_ENCONTRADO si aún no cerró ninguna unidad', async () => {
    execute.mockRejectedValueOnce(new CierreNoEncontradoException());
    const res = await request(app.getHttpServer())
      .get('/seguimiento/me/cierres/ultimo')
      .expect(404);
    expect(res.body).toMatchObject({
      status: 404,
      codigo: 'CIERRE_NO_ENCONTRADO',
    });
  });
});
