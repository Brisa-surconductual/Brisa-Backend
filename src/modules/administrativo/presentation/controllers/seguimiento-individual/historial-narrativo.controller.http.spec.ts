import { instalarFiltroGlobalDeBrisa } from '../../../../../../test/support/excepciones-http';
import {
  type ExecutionContext,
  type INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { RolesGuard } from '../../../../../shared/presentation/guards/role-guard';
import { SessionAuthGuard } from '../../../../usuarios/presentation/guards/session-auth.guard';
import { SessionScopeGuard } from '../../../../usuarios/presentation/guards/session-scope.guard';
import { AuditoriaService } from '../../../application/services/auditoria.service';
import { accesoIndividualPrueba } from '../../../application/support/testing/acceso-individual.fixture';
import { ConsultarHistorialBrisaUseCase } from '../../../application/use-cases/seguimiento-individual/consultar-historial-brisa.use-case';
import { ConsultarHistorialNarrativoUseCase } from '../../../application/use-cases/seguimiento-individual/consultar-historial-narrativo.use-case';
import { PermisoIndividualGuard } from '../../guards/permiso-individual.guard';
import {
  HistorialBrisaController,
  HistorialNarrativoController,
} from './historial-narrativo.controller';

const RUTA = '/admin/participantes/P-7F3A91C2/historial-narrativo';
const BRISA = '/admin/narrativa/brisa/historial';

const autenticar = (c: ExecutionContext): boolean => {
  const req = c.switchToHttp().getRequest<{
    headers: Record<string, string>;
    autenticacion?: unknown;
  }>();
  req.autenticacion = {
    usuario: {
      id_usuario: '00000000-0000-4000-8000-0000000000ad',
      rol: req.headers['x-test-role'] ?? 'ADMINISTRATIVO',
    },
    sesion: {
      id_sesion: '00000000-0000-4000-8000-0000000a0701',
      alcance_sesion: 'COMPLETA',
    },
  };
  return true;
};

describe('Historial narrativo (HTTP, RF-119)', () => {
  let app: INestApplication<App>;
  const consultar = jest.fn();
  const deGestionBrisa = jest.fn();
  const acceso = accesoIndividualPrueba();
  const registrarIntento = jest.fn();
  const pagina = { total: 0, offset: 0, limit: 20, registros: [] };

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [HistorialNarrativoController, HistorialBrisaController],
      providers: [
        RolesGuard,
        SessionScopeGuard,
        PermisoIndividualGuard,
        {
          provide: ConsultarHistorialNarrativoUseCase,
          useValue: { execute: consultar },
        },
        {
          provide: ConsultarHistorialBrisaUseCase,
          useValue: { execute: deGestionBrisa },
        },
        acceso.provider,
        { provide: AuditoriaService, useValue: { registrarIntento } },
      ],
    })
      .overrideGuard(SessionAuthGuard)
      .useValue({ canActivate: autenticar })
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

  beforeEach(() => {
    consultar.mockReset().mockResolvedValue(pagina);
    deGestionBrisa.mockReset().mockResolvedValue(pagina);
    acceso.vigente.mockReset().mockResolvedValue(true);
    acceso.fijarModalidad('POR_PERMISO');
    registrarIntento.mockReset().mockResolvedValue(undefined);
  });

  afterAll(() => app?.close());

  const get = (ruta: string) => request(app.getHttpServer()).get(ruta);

  it('pasa los filtros convertidos y no permite caché', async () => {
    await get(
      `${RUTA}?tipo_evento=CAMBIO_ETAPA&desde=2026-12-01T00:00:00.000Z&hasta=2026-12-02T00:00:00.000Z&offset=20&limit=10`,
    )
      .expect(200)
      .expect('Cache-Control', 'no-store');

    expect(consultar).toHaveBeenCalledWith(expect.anything(), 'P-7F3A91C2', {
      tipoEvento: 'CAMBIO_ETAPA',
      desde: new Date('2026-12-01T00:00:00.000Z'),
      hasta: new Date('2026-12-02T00:00:00.000Z'),
      offset: 20,
      limit: 10,
    });
  });

  it.each([
    'tipo_evento=OTRO',
    'desde=ayer',
    'desde=2026-W50',
    'desde=20261201',
    'hasta=2026-12-01',
    'hasta=2026-12-01T10:00:00',
    'offset=99999999999999999999',
    'limit=101',
    'id_usuario=x',
  ])('400 con %s', async (query) => {
    await get(`${RUTA}?${query}`).expect(400);
    expect(consultar).not.toHaveBeenCalled();
  });

  it('403 al administrativo sin permiso explícito', async () => {
    acceso.vigente.mockResolvedValue(false);

    await get(RUTA).expect(403);
    expect(consultar).not.toHaveBeenCalled();
    expect(registrarIntento).toHaveBeenCalled();
  });

  it.each([RUTA, BRISA])('403 a un estudiante en %s', async (ruta) => {
    await get(ruta).set('x-test-role', 'ESTUDIANTE').expect(403);
  });

  it('entrega los cambios de Brisa sin exigir permiso individual', async () => {
    acceso.vigente.mockResolvedValue(false);

    await get(BRISA).expect(200).expect(pagina);
    expect(deGestionBrisa).toHaveBeenCalledWith({ offset: 0, limit: 20 });
  });
});
