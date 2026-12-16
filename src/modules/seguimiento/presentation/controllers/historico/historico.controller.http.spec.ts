import {
  ForbiddenException,
  ValidationPipe,
  type CanActivate,
  type ExecutionContext,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { RolesGuard } from '../../../../../shared/presentation/guards/role-guard';
import { SesionNoActivaException } from '../../../../usuarios/domain/exeption/sesion-no-activa.exception';
import { SessionAuthGuard } from '../../../../usuarios/presentation/guards/session-auth.guard';
import { SessionScopeGuard } from '../../../../usuarios/presentation/guards/session-scope.guard';
import { HistorialNoDisponibleException } from '../../../application/ports/historial-progreso.repository';
import { ConsultarHistoricoUseCase } from '../../../application/use-cases/progreso/consultar-historico.use-case';
import { HistoricoController } from './historico.controller';

const contrato = { indicador: 'ADHERENCIA', unidades: [], mensaje: 'x' };
const RUTA = '/seguimiento/me/historico';

describe('GET /seguimiento/me/historico', () => {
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
      controllers: [HistoricoController],
      providers: [
        { provide: ConsultarHistoricoUseCase, useValue: { execute } },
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
    // La misma configuración global de main.ts.
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
  });

  beforeEach(() => {
    sesion = 'valida';
    execute.mockReset().mockResolvedValue(contrato);
  });

  afterAll(() => app.close());

  it('200 sin caché, con el usuario de la sesión y ultimas numérico', async () => {
    const res = await request(app.getHttpServer())
      .get(RUTA)
      .query({ indicador: 'ADHERENCIA', ultimas: '4' })
      .expect(200);
    expect(res.body).toEqual(contrato);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(execute).toHaveBeenCalledWith('usuario-de-sesion', {
      indicador: 'ADHERENCIA',
      ultimas: 4,
    });
  });

  it.each([{}, { indicador: 'PESO' }, { indicador: 'adherencia' }])(
    '400 INDICADOR_NO_VALIDO con %o',
    async (query) => {
      const res = await request(app.getHttpServer())
        .get(RUTA)
        .query(query)
        .expect(400);
      expect(res.body).toMatchObject({ codigo: 'INDICADOR_NO_VALIDO' });
      expect(execute).not.toHaveBeenCalled();
    },
  );

  it.each([
    { ultimas: '0' },
    { ultimas: '53' },
    { ultimas: '1.5' },
    { ultimas: 'abc' },
    { id_usuario: 'otro' },
  ])('400 PARAMETRO_INVALIDO con %o', async (extra) => {
    const res = await request(app.getHttpServer())
      .get(RUTA)
      .query({ indicador: 'CRAVING', ...extra })
      .expect(400);
    expect(res.body).toMatchObject({ codigo: 'PARAMETRO_INVALIDO' });
    expect(execute).not.toHaveBeenCalled();
  });

  it.each([
    ['sin-sesion', 401, 'NO_AUTENTICADO'],
    ['sin-rol', 403, 'ROL_NO_PERMITIDO'],
  ] as const)('%s responde %i', async (estado, status, codigo) => {
    sesion = estado;
    const res = await request(app.getHttpServer())
      .get(RUTA)
      .query({ indicador: 'CRAVING' })
      .expect(status);
    expect(res.body).toMatchObject({ status, codigo });
    expect(execute).not.toHaveBeenCalled();
  });

  it('500 con el mensaje de RF-76 sin exponer la causa', async () => {
    execute.mockRejectedValue(
      new HistorialNoDisponibleException(new Error('password=secreto')),
    );
    const res = await request(app.getHttpServer())
      .get(RUTA)
      .query({ indicador: 'PROGRESO' })
      .expect(500);
    expect(res.body).toEqual({
      status: 500,
      codigo: 'ERROR_CONSULTA_HISTORICO',
      mensaje: 'No fue posible consultar las métricas históricas del usuario.',
    });
  });
});
