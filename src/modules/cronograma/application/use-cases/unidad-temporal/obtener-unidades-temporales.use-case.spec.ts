import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ObtenerUnidadesTemporalesUseCase } from './obtener-unidades-temporales.use-case';
import { UnidadTemporal } from '../../../domain/entities/unidad-temporal.entity';
import { UnidadTemporalRepository } from '../../../domain/repositories/unidad-temporal.repository';
import { CronogramaRepository } from '../../../domain/repositories/cronograma.repository';
import { ContenidoCronogramaRepository } from '../../../domain/repositories/contenido-cronograma.repository';
import { CronogramaController } from '../../../presentation/cronograma.controller';
import { ROLES_KEY } from '../../../../../shared/presentation/decorators/roles.decorator';
import { RolesGuard } from '../../../../../shared/presentation/guards/role-guard';
import { Rol } from '../../../../usuarios/domain/enums/rol.enum';
import { SessionAuthGuard } from '../../../../usuarios/presentation/guards/session-auth.guard';
import { SessionScopeGuard } from '../../../../usuarios/presentation/guards/session-scope.guard';
import { CsrfSessionGuard } from '../../../../usuarios/presentation/guards/csrf-session.guard';

const unidad = (id: string, orden: number) =>
  new UnidadTemporal(
    id,
    'cronograma-1',
    `Semana ${orden}`,
    orden,
    new Date('2026-11-02T00:00:00.000Z'),
    new Date('2026-11-08T00:00:00.000Z'),
    orden === 1,
    new Date('2026-10-01T00:00:00.000Z'),
    new Date('2026-10-02T00:00:00.000Z'),
  );

describe('ObtenerUnidadesTemporalesUseCase · contador de contenidos', () => {
  const unidades = { obtenerUnidadesTemporalesPorIdCronograma: jest.fn() };
  const cronogramas = { buscarPorId: jest.fn() };
  const contenidos = { contarPorUnidadesTemporales: jest.fn() };
  const useCase = new ObtenerUnidadesTemporalesUseCase(
    unidades as unknown as UnidadTemporalRepository,
    cronogramas as unknown as CronogramaRepository,
    contenidos as unknown as ContenidoCronogramaRepository,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    cronogramas.buscarPorId.mockResolvedValue({
      id_cronograma: 'cronograma-1',
    });
  });

  it('CP-01 sin unidades devuelve [] y no ejecuta el conteo', async () => {
    unidades.obtenerUnidadesTemporalesPorIdCronograma.mockResolvedValue([]);

    await expect(useCase.execute('cronograma-1')).resolves.toEqual([]);
    expect(contenidos.contarPorUnidadesTemporales).not.toHaveBeenCalled();
  });

  it('CP-02 una unidad sin asociaciones recibe 0', async () => {
    unidades.obtenerUnidadesTemporalesPorIdCronograma.mockResolvedValue([
      unidad('u-1', 1),
    ]);
    contenidos.contarPorUnidadesTemporales.mockResolvedValue(new Map());

    const [respuesta] = await useCase.execute('cronograma-1');
    expect(respuesta.cantidadContenidosAsociados).toBe(0);
  });

  it('CP-03 una unidad con varias asociaciones recibe la cantidad exacta', async () => {
    unidades.obtenerUnidadesTemporalesPorIdCronograma.mockResolvedValue([
      unidad('u-1', 1),
    ]);
    contenidos.contarPorUnidadesTemporales.mockResolvedValue(
      new Map([['u-1', 3]]),
    );

    const [respuesta] = await useCase.execute('cronograma-1');
    expect(respuesta.cantidadContenidosAsociados).toBe(3);
  });

  it('CP-04 cada unidad recibe su propio contador en una sola consulta', async () => {
    unidades.obtenerUnidadesTemporalesPorIdCronograma.mockResolvedValue([
      unidad('u-1', 1),
      unidad('u-2', 2),
      unidad('u-3', 3),
    ]);
    contenidos.contarPorUnidadesTemporales.mockResolvedValue(
      new Map([
        ['u-1', 2],
        ['u-3', 1],
      ]),
    );

    const respuesta = await useCase.execute('cronograma-1');

    expect(
      respuesta.map((item) => [
        item.idUnidadTemporal,
        item.cantidadContenidosAsociados,
      ]),
    ).toEqual([
      ['u-1', 2],
      ['u-2', 0],
      ['u-3', 1],
    ]);
    expect(contenidos.contarPorUnidadesTemporales).toHaveBeenCalledTimes(1);
    expect(contenidos.contarPorUnidadesTemporales).toHaveBeenCalledWith([
      'u-1',
      'u-2',
      'u-3',
    ]);
  });

  it('CP-06 si el conteo falla se propaga el error, sin ceros falsos', async () => {
    const fallo = new Error('conexión perdida');
    unidades.obtenerUnidadesTemporalesPorIdCronograma.mockResolvedValue([
      unidad('u-1', 1),
    ]);
    contenidos.contarPorUnidadesTemporales.mockRejectedValue(fallo);

    await expect(useCase.execute('cronograma-1')).rejects.toBe(fallo);
  });

  it('CP-07 conserva los campos anteriores con su significado', async () => {
    unidades.obtenerUnidadesTemporalesPorIdCronograma.mockResolvedValue([
      unidad('u-1', 1),
    ]);
    contenidos.contarPorUnidadesTemporales.mockResolvedValue(
      new Map([['u-1', 1]]),
    );

    const [respuesta] = await useCase.execute('cronograma-1');

    expect({ ...respuesta }).toEqual({
      nombreCronograma: '',
      nombreUnidadTemporal: 'Semana 1',
      idUnidadTemporal: 'u-1',
      orden: 1,
      esUtilizadoPorUsuario: true,
      tiene_historia: false,
      fechaInicio: new Date('2026-11-02T00:00:00.000Z'),
      fechaFin: new Date('2026-11-08T00:00:00.000Z'),
      fechaCreacion: new Date('2026-10-01T00:00:00.000Z'),
      fechaActualizacion: new Date('2026-10-02T00:00:00.000Z'),
      cantidadContenidosAsociados: 1,
    });
  });

  it('conserva la comprobación de existencia del cronograma', async () => {
    cronogramas.buscarPorId.mockResolvedValue(null);

    await expect(useCase.execute('inexistente')).rejects.toThrow(
      'Cronograma no encontrado',
    );
    expect(
      unidades.obtenerUnidadesTemporalesPorIdCronograma,
    ).not.toHaveBeenCalled();
    expect(contenidos.contarPorUnidadesTemporales).not.toHaveBeenCalled();
  });

  it('CP-08 una nueva lectura refleja asociaciones agregadas o eliminadas', async () => {
    // Datos simulados en memoria: el contador se deriva de las asociaciones en cada lectura.
    const asociaciones = [{ id: 'a-1', id_unidad_temporal: 'u-1' }];
    contenidos.contarPorUnidadesTemporales.mockImplementation(
      (ids: string[]) => {
        const mapa = new Map<string, number>();
        for (const { id_unidad_temporal } of asociaciones)
          if (ids.includes(id_unidad_temporal))
            mapa.set(
              id_unidad_temporal,
              (mapa.get(id_unidad_temporal) ?? 0) + 1,
            );
        return Promise.resolve(mapa);
      },
    );
    unidades.obtenerUnidadesTemporalesPorIdCronograma.mockResolvedValue([
      unidad('u-1', 1),
    ]);
    const leer = async () =>
      (await useCase.execute('cronograma-1'))[0].cantidadContenidosAsociados;

    expect(await leer()).toBe(1);
    asociaciones.push({ id: 'a-2', id_unidad_temporal: 'u-1' });
    expect(await leer()).toBe(2);
    asociaciones.splice(0, 2);
    expect(await leer()).toBe(0);
  });
});

describe('CP-09 autorización del endpoint de unidades temporales', () => {
  // Solo se lee su metadata; el método nunca se invoca.
  const handler = Object.getOwnPropertyDescriptor(
    CronogramaController.prototype,
    'obtenerUnidadesTemporales',
  )!.value as object;

  it('conserva los roles ADMINISTRATIVO y COORDINADOR_PSI', () =>
    expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual([
      Rol.ADMINISTRATIVO,
      Rol.COORDINADOR_PSI,
    ]));

  it('conserva sesión, alcance, rol y CSRF como guardas', () =>
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([
      SessionAuthGuard,
      SessionScopeGuard,
      RolesGuard,
      CsrfSessionGuard,
    ]));
});
