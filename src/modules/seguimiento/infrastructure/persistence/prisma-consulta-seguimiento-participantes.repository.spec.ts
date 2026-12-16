import type { PrismaService } from '../../../../../prisma/prisma.service';
import { PrismaConsultaSeguimientoParticipantesRepository } from './prisma-consulta-seguimiento-participantes.repository';

describe('PrismaConsultaSeguimientoParticipantesRepository', () => {
  let queryRaw: jest.Mock;
  let repositorio: PrismaConsultaSeguimientoParticipantesRepository;

  beforeEach(() => {
    queryRaw = jest.fn();
    repositorio = new PrismaConsultaSeguimientoParticipantesRepository({
      $queryRaw: queryRaw,
    } as unknown as PrismaService);
  });

  it('indicadoresLote: una sola consulta para N participantes (sin N+1)', async () => {
    queryRaw.mockResolvedValue([]);
    await repositorio.indicadoresLote(['P-1', 'P-2', 'P-3', 'P-4']);
    expect(queryRaw).toHaveBeenCalledTimes(1);
  });

  it('alertasActivasLote: una sola consulta para N participantes (sin N+1)', async () => {
    queryRaw.mockResolvedValue([]);
    await repositorio.alertasActivasLote(['P-1', 'P-2', 'P-3']);
    expect(queryRaw).toHaveBeenCalledTimes(1);
  });

  it('con una lista vacía no consulta la base de datos', async () => {
    await expect(repositorio.indicadoresLote([])).resolves.toEqual([]);
    await expect(repositorio.alertasActivasLote([])).resolves.toEqual([]);
    expect(queryRaw).not.toHaveBeenCalled();
  });

  it('resumen: un participante sin fila devuelve null', async () => {
    queryRaw.mockResolvedValue([]);
    await expect(repositorio.resumen('P-1')).resolves.toBeNull();
    expect(queryRaw).toHaveBeenCalledTimes(1);
  });

  it('alertas: sin alertas devuelve null y con total mayor a 0 devuelve la página', async () => {
    queryRaw.mockResolvedValueOnce([{ total: 0, alertas: [] }]);
    await expect(repositorio.alertas('P-1', 0, 20)).resolves.toBeNull();

    const pagina = { total: 2, alertas: [] };
    queryRaw.mockResolvedValueOnce([pagina]);
    await expect(repositorio.alertas('P-1', 40, 20)).resolves.toBe(pagina);
  });

  it('alerta: inexistente devuelve null', async () => {
    queryRaw.mockResolvedValue([]);
    await expect(
      repositorio.alerta('3f0c1d52-8a4e-4c1b-9a53-0c7f6f1d2e10'),
    ).resolves.toBeNull();
  });
});
