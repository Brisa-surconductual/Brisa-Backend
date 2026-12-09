import { instalarFiltroGlobalDeBrisa } from '../../../../test/support/excepciones-http';
import {
  type CanActivate,
  type ExecutionContext,
  type INestApplication,
  Logger,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { Server } from 'node:http';
import { CronogramaUbicacionPort } from '../../cronograma/application/ports/cronograma-ubicacion.port';
import { ModuloSistema } from '../../cronograma/domain/entities/modulo-sistema.entity';
import type { AuthenticatedInternalModuleRequest } from '../../cronograma/presentation/http/authenticated-internal-module-request';
import { ConsultarDatosDiarioSeguimientoUseCase } from '../application/use-cases/consultar-datos-diario-seguimiento.use-case';
import {
  DatosDiarioSeguimientoRepository,
  type DatosLeidosDiario,
} from '../domain/repositories/datos-diario-seguimiento.repository';
import { DiarioSeguimientoController } from './diario-seguimiento.controller';
import { DiarioModuloInternoGuard } from './guards/diario-modulo-interno.guard';

const usuario = '3d60816b-945b-4f85-91d3-5bfa1656e111';
const ruta = `/internal/diario/usuarios/${usuario}/seguimiento`;

/** Simula la credencial de módulo: el código llega en una cabecera de prueba. */
class ModuloDePrueba implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context
      .switchToHttp()
      .getRequest<AuthenticatedInternalModuleRequest>();
    const codigo = req.header('x-test-modulo') ?? 'SEGUIM';
    req.moduloInterno = new ModuloSistema(`mod-${codigo}`, codigo, codigo);
    return true;
  }
}

const leidos: DatosLeidosDiario = {
  periodo: {
    inicio_efectivo: '2026-11-26',
    fin_efectivo: '2026-11-28',
    ajustado: false,
  },
  entradas: [],
  indice: [],
  metricas: 'NO_DISPONIBLES',
};

jest.setTimeout(30_000);

describe('GET /internal/diario/usuarios/:id/seguimiento (RF-51)', () => {
  let app: INestApplication<Server>;
  const repo = {
    buscarModuloActivo: jest.fn(),
    verificarTitular: jest.fn(),
    leer: jest.fn(),
    auditarRechazo: jest.fn(),
  };
  const cronograma = { unidadesEfectivasUsuario: jest.fn() };
  let logError: jest.SpyInstance;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [DiarioSeguimientoController],
      providers: [
        ConsultarDatosDiarioSeguimientoUseCase,
        { provide: DatosDiarioSeguimientoRepository, useValue: repo },
        { provide: CronogramaUbicacionPort, useValue: cronograma },
      ],
    })
      .overrideGuard(DiarioModuloInternoGuard)
      .useClass(ModuloDePrueba)
      .compile();
    app = modulo.createNestApplication();
    instalarFiltroGlobalDeBrisa(app);
    await app.init();
  });

  afterAll(() => app.close());

  beforeEach(() => {
    jest.resetAllMocks();
    logError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    repo.verificarTitular.mockResolvedValue('VIGENTE');
    repo.leer.mockResolvedValue(leidos);
    cronograma.unidadesEfectivasUsuario.mockResolvedValue({
      tiene_cronograma: false,
      finalizado: false,
      unidades: [],
    });
  });

  const get = (query = '', modulo?: string) => {
    const peticion = request(app.getHttpServer()).get(ruta + query);
    return modulo ? peticion.set('x-test-modulo', modulo) : peticion;
  };

  it('responde el contrato con no-store y pasa los parámetros del RF', async () => {
    const respuesta = await get(
      '?periodo_inicio=2026-11-26&periodo_fin=2026-11-28',
    ).expect(200);
    expect(respuesta.headers['cache-control']).toBe('no-store');
    expect(respuesta.body).toMatchObject({
      id_usuario: usuario,
      categorias_retornadas: ['DATOS_ESTRUCTURADOS', 'METRICAS_ACTIVIDAD'],
      datos_estructurados: { total_entradas_retornadas: 0 },
      metricas_actividad: { estado: 'NO_DISPONIBLES' },
    });
    expect(repo.leer).toHaveBeenCalledWith(
      expect.objectContaining({
        idUsuario: usuario,
        periodo: { inicio: '2026-11-26', fin: '2026-11-28' },
        auditoria: expect.objectContaining({
          idModulo: 'mod-SEGUIM',
        }) as object,
      }),
    );
  });

  it.each([
    [
      'separadas por comas',
      '?categorias_solicitadas=METRICAS_ACTIVIDAD,DATOS_ESTRUCTURADOS',
    ],
    [
      'repetidas',
      '?categorias_solicitadas=METRICAS_ACTIVIDAD&categorias_solicitadas=DATOS_ESTRUCTURADOS',
    ],
  ])('acepta categorías %s', async (_caso, query) => {
    await get(query).expect(200);
    expect(repo.leer).toHaveBeenCalledWith(
      expect.objectContaining({
        categorias: ['DATOS_ESTRUCTURADOS', 'METRICAS_ACTIVIDAD'],
      }),
    );
  });

  it('acepta una sola categoría', async () => {
    repo.leer.mockResolvedValue({ ...leidos, indice: null, metricas: null });
    const respuesta = await get(
      '?categorias_solicitadas=DATOS_ESTRUCTURADOS',
    ).expect(200);
    expect(respuesta.body).not.toHaveProperty('metricas_actividad');
  });

  it('deniega a un módulo distinto de SEGUIM', async () => {
    await get('', 'CHAT').expect(403, {
      status: 403,
      codigo: 'MODULO_NO_AUTORIZADO',
      mensaje: 'El módulo no está autorizado para consultar el diario.',
    });
    expect(repo.leer).not.toHaveBeenCalled();
  });

  it.each([
    '?fecha_inicio=2026-11-26',
    '?id_usuario=3d60816b-945b-4f85-91d3-5bfa1656e222',
    '?periodo_inicio=2026-02-30',
    '?periodo_inicio=2026-11-01&periodo_inicio=2026-11-02',
    '?categorias_solicitadas=TEXTO',
    '?categorias_solicitadas=',
    '?unidad_temporal_referencia=1',
  ])('rechaza %s como consulta inválida', async (query) => {
    await get(query).expect(400, {
      status: 400,
      codigo: 'DIARIO_CONSULTA_INVALIDA',
      mensaje: 'Los parámetros de consulta no son válidos.',
    });
    expect(repo.auditarRechazo).toHaveBeenCalledWith(
      expect.any(Object),
      'DENEGADA',
      'DIARIO_CONSULTA_INVALIDA',
    );
  });

  it('rechaza el rango invertido con el mensaje del RF', async () => {
    await get('?periodo_inicio=2026-11-30&periodo_fin=2026-11-29').expect(400, {
      status: 400,
      codigo: 'DIARIO_PERIODO_INVALIDO',
      mensaje:
        'El rango de fechas solicitado es inválido. La fecha de inicio debe ser igual o anterior a la fecha de fin.',
    });
  });

  it('rechaza una unidad que no pertenece al usuario', async () => {
    await get(
      '?unidad_temporal_referencia=3d60816b-945b-4f85-91d3-5bfa1656e999',
    ).expect(400, {
      status: 400,
      codigo: 'DIARIO_UNIDAD_TEMPORAL_INVALIDA',
      mensaje:
        'La unidad temporal de referencia no pertenece al cronograma del usuario.',
    });
  });

  it.each([
    [
      'NO_ENCONTRADO',
      404,
      'DIARIO_USUARIO_NO_ENCONTRADO',
      'El usuario solicitado no está registrado en el sistema.',
    ],
    [
      'CONSENTIMIENTO_NO_VIGENTE',
      403,
      'DIARIO_CONSENTIMIENTO_NO_VIGENTE',
      'Los datos del usuario no pueden ser expuestos. El consentimiento de tratamiento de datos no se encuentra vigente.',
    ],
  ])('titular %s → %i', async (estado, status, codigo, mensaje) => {
    repo.verificarTitular.mockResolvedValue(estado);
    await get().expect(status, { status, codigo, mensaje });
  });

  it('responde 503 con el mensaje del RF y registra la causa', async () => {
    repo.leer.mockRejectedValue(new Error('db caída'));
    await get().expect(503, {
      status: 503,
      codigo: 'DIARIO_SEGUIMIENTO_NO_DISPONIBLE',
      mensaje:
        'El repositorio de entradas del diario no está disponible temporalmente. Reintente la consulta en unos momentos.',
    });
    expect(logError).toHaveBeenCalledWith(
      'Fallo al exponer los datos del diario a Seguimiento.',
      expect.stringContaining('db caída'),
    );
  });

  it('un usuario no UUID en la ruta es consulta inválida', async () => {
    await request(app.getHttpServer())
      .get('/internal/diario/usuarios/abc/seguimiento')
      .expect(400);
  });
});
