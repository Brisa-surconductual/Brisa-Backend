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
import { ConsultarResumenSeguimientoUseCase } from '../application/use-cases/progreso/consultar-resumen-seguimiento.use-case';
import { ResumenSeguimientoController } from './resumen-seguimiento.controller';

const contrato = {
  unidad_actual: {
    id_unidad_temporal: 'u2',
    nombre_unidad: 'Semana 2',
    orden_unidad: 2,
  },
  racha: {
    disponible: true,
    valor: 5,
    maximo_historico: 9,
    estado_racha: 'ACTIVA',
    estado_indicador: 'ACTUALIZADO',
    fecha_ultimo_calculo: '2026-12-06T05:15:40.000Z',
  },
  tendencia_consumo: {
    disponible: true,
    valor: 'REDUCCION',
    tipo_valor: 'PROVISIONAL',
    estado_indicador: 'ACTUALIZADO',
    fecha_ultimo_calculo: '2026-12-06T05:15:40.000Z',
  },
  adherencia: {
    disponible: true,
    valor: 71.9,
    tipo_valor: 'PROVISIONAL',
    estado_indicador: 'DESACTUALIZADO',
    fecha_ultimo_calculo: '2026-12-06T05:15:40.000Z',
  },
  estado_emocional_predominante: {
    disponible: true,
    valor: [{ codigo: 'ANSIOSO', etiqueta: 'Ansioso' }],
    estado_indicador: 'ACTUALIZADO',
    fecha_ultimo_calculo: '2026-12-06T05:15:40.000Z',
  },
  ultimo_progreso: {
    disponible: true,
    id_unidad_temporal: 'u1',
    puntaje: 68,
    nivel: 'AVANZADO',
    sin_participacion: false,
    estado_indicador: 'ACTUALIZADO',
    fecha_ultimo_calculo: '2026-12-06T05:15:40.000Z',
  },
  retroalimentacion: {
    disponible: true,
    id_unidad_temporal: 'u1',
    mensaje: 'Vas por buen camino',
    version_plantilla: 1,
    provisional: true,
    estado_indicador: 'ACTUALIZADO',
    fecha_ultimo_calculo: '2026-12-06T05:15:40.000Z',
  },
  fecha_generacion: '2026-12-06T14:00:00.000Z',
};

describe('GET /seguimiento/me/resumen', () => {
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
      controllers: [ResumenSeguimientoController],
      providers: [
        { provide: ConsultarResumenSeguimientoUseCase, useValue: { execute } },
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
      .get('/seguimiento/me/resumen')
      .query({ id_usuario: 'otro-usuario' })
      .expect(200);
    expect(res.body).toEqual(contrato);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(execute).toHaveBeenCalledWith('usuario-de-sesion');
  });

  it('401 NO_AUTENTICADO sin sesión activa', async () => {
    sesion = 'sin-sesion';
    const res = await request(app.getHttpServer())
      .get('/seguimiento/me/resumen')
      .expect(401);
    expect(res.body).toMatchObject({ status: 401, codigo: 'NO_AUTENTICADO' });
    expect(execute).not.toHaveBeenCalled();
  });

  it('403 ROL_NO_PERMITIDO si no es estudiante con sesión completa', async () => {
    sesion = 'sin-rol';
    const res = await request(app.getHttpServer())
      .get('/seguimiento/me/resumen')
      .expect(403);
    expect(res.body).toMatchObject({ status: 403, codigo: 'ROL_NO_PERMITIDO' });
    expect(execute).not.toHaveBeenCalled();
  });
});
