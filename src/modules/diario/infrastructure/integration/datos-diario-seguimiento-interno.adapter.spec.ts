import { DatosDiarioSeguimientoNoDisponibleException } from '../../application/ports/fallos-persistencia-diario';
import type { ConsultarDatosDiarioSeguimientoUseCase } from '../../application/use-cases/consultar-datos-diario-seguimiento.use-case';
import type { DatosDiarioSeguimientoRepository } from '../../domain/repositories/datos-diario-seguimiento.repository';
import { DatosDiarioSeguimientoInternoAdapter } from './datos-diario-seguimiento-interno.adapter';

describe('DatosDiarioSeguimientoInternoAdapter (RF-51, M-05 en proceso)', () => {
  const solicitud = { id_usuario: '3d60816b-945b-4f85-91d3-5bfa1656e111' };
  const repo = { buscarModuloActivo: jest.fn() };
  const useCase = { execute: jest.fn() };
  const adapter = new DatosDiarioSeguimientoInternoAdapter(
    repo as unknown as DatosDiarioSeguimientoRepository,
    useCase as unknown as ConsultarDatosDiarioSeguimientoUseCase,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    useCase.execute.mockResolvedValue({ id_usuario: solicitud.id_usuario });
  });

  it('consulta como el módulo SEGUIM registrado', async () => {
    repo.buscarModuloActivo.mockResolvedValue('mod-seguim');
    await expect(adapter.consultar(solicitud)).resolves.toEqual({
      id_usuario: solicitud.id_usuario,
    });
    expect(repo.buscarModuloActivo).toHaveBeenCalledWith('SEGUIM');
    expect(useCase.execute).toHaveBeenCalledWith(
      { id: 'mod-seguim', codigo: 'SEGUIM' },
      solicitud,
    );
  });

  it('con SEGUIM inactivo delega sin id para que el caso de uso deniegue y audite', async () => {
    repo.buscarModuloActivo.mockResolvedValue(null);
    await adapter.consultar(solicitud);
    expect(useCase.execute).toHaveBeenCalledWith(
      { id: null, codigo: 'SEGUIM' },
      solicitud,
    );
  });

  it('si no puede leer el registro de módulos responde no disponible', async () => {
    const causa = new Error('db');
    repo.buscarModuloActivo.mockRejectedValue(causa);
    const error = (await adapter
      .consultar(solicitud)
      .catch((e: unknown) => e)) as DatosDiarioSeguimientoNoDisponibleException;
    expect(error).toBeInstanceOf(DatosDiarioSeguimientoNoDisponibleException);
    expect(error.codigo).toBe('DIARIO_SEGUIMIENTO_NO_DISPONIBLE');
    expect(error.cause).toBe(causa);
    expect(useCase.execute).not.toHaveBeenCalled();
  });
});
