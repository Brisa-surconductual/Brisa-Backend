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
import { SessionScopeGuard } from '../../usuarios/presentation/guards/session-scope.guard';
import { ConsultarLogrosUseCase } from '../application/use-cases/progreso/consultar-logros.use-case';
import { LogrosController } from './logros.controller';

const contrato = {
  total_catalogo: 6,
  total_alcanzados: 1,
  logros: [
    {
      codigo: 'LOG-01',
      nombre: 'Racha de 7 días',
      descripcion: 'Pasaste siete días seguidos sin vapear.',
      alcanzado: true,
      fecha_cumplimiento: '2026-12-10',
      condicion: 'racha_dias_sin_vapeo >= 7',
    },
  ],
};

describe('GET /seguimiento/me/logros', () => {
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
      controllers: [LogrosController],
      providers: [{ provide: ConsultarLogrosUseCase, useValue: { execute } }],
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
      .get('/seguimiento/me/logros')
      .query({ id_usuario: 'otro-usuario' })
      .expect(200);
    expect(res.body).toEqual(contrato);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(execute).toHaveBeenCalledWith('usuario-de-sesion');
  });

  it('401 NO_AUTENTICADO sin sesión activa', async () => {
    sesion = 'sin-sesion';
    const res = await request(app.getHttpServer())
      .get('/seguimiento/me/logros')
      .expect(401);
    expect(res.body).toMatchObject({ status: 401, codigo: 'NO_AUTENTICADO' });
    expect(execute).not.toHaveBeenCalled();
  });

  it('403 ROL_NO_PERMITIDO si no es estudiante con sesión completa', async () => {
    sesion = 'sin-rol';
    const res = await request(app.getHttpServer())
      .get('/seguimiento/me/logros')
      .expect(403);
    expect(res.body).toMatchObject({ status: 403, codigo: 'ROL_NO_PERMITIDO' });
    expect(execute).not.toHaveBeenCalled();
  });
});
