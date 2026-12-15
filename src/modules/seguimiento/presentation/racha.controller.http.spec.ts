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
import { ConsultarRachaUseCase } from '../application/use-cases/consultar-racha.use-case';
import { RachaController } from './racha.controller';

const contrato = {
  racha_activa: 5,
  estado_racha: 'ACTIVA',
  maximo_historico_racha: 9,
  fecha_ultimo_consumo: '2026-11-29',
  fecha_ultima_ruptura: '2026-11-29',
  causa_ultima_ruptura: 'CONSUMO',
  estado_indicador: 'ACTUALIZADO',
  fecha_ultimo_calculo: '2026-12-06T05:15:40.000Z',
};

describe('GET /seguimiento/me/racha', () => {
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
      controllers: [RachaController],
      providers: [{ provide: ConsultarRachaUseCase, useValue: { execute } }],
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
      .get('/seguimiento/me/racha')
      .query({ id_usuario: 'otro-usuario' })
      .expect(200);
    expect(res.body).toEqual(contrato);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(execute).toHaveBeenCalledWith('usuario-de-sesion');
  });

  it('401 NO_AUTENTICADO sin sesión activa', async () => {
    sesion = 'sin-sesion';
    const res = await request(app.getHttpServer())
      .get('/seguimiento/me/racha')
      .expect(401);
    expect(res.body).toMatchObject({ status: 401, codigo: 'NO_AUTENTICADO' });
    expect(execute).not.toHaveBeenCalled();
  });

  it('403 ROL_NO_PERMITIDO si no es estudiante con sesión completa', async () => {
    sesion = 'sin-rol';
    const res = await request(app.getHttpServer())
      .get('/seguimiento/me/racha')
      .expect(403);
    expect(res.body).toMatchObject({ status: 403, codigo: 'ROL_NO_PERMITIDO' });
    expect(execute).not.toHaveBeenCalled();
  });
});
