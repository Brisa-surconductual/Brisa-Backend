import type { PrismaService } from '../../../../../prisma/prisma.service';
import { PrismaEstadoPerfilNarrativoRepository } from './prisma-estado-perfil-narrativo.repository';

const ANA = '3f6c1a52-8c0e-4a1d-9a55-0d8f9d0a7b11';

describe('PrismaEstadoPerfilNarrativoRepository', () => {
  const count = jest.fn<Promise<number>, [unknown]>();
  const repositorio = new PrismaEstadoPerfilNarrativoRepository({
    perfil_narrativo: { count },
  } as unknown as PrismaService);

  it.each([
    [1, true],
    [0, false],
  ])('con %i perfiles activos responde %s', async (total, esperado) => {
    count.mockResolvedValue(total);

    await expect(repositorio.tienePerfilActivo(ANA)).resolves.toBe(esperado);
    expect(count).toHaveBeenLastCalledWith({
      where: { estado: 'ACTIVO', id_usuario: ANA },
    });
  });
});
