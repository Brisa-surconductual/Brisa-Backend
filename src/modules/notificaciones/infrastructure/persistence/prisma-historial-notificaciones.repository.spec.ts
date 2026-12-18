import { Prisma } from '@prisma/client';
import type { PrismaService } from '../../../../../prisma/prisma.service';
import { PrismaHistorialNotificacionesRepository } from './prisma-historial-notificaciones.repository';

describe('PrismaHistorialNotificacionesRepository', () => {
  const idUsuario = '3d60816b-945b-4f85-91d3-5bfa1656e111';

  function crear() {
    const queryRawUnsafe = jest.fn();
    const executeRaw = jest.fn();
    const prisma = {
      $queryRawUnsafe: queryRawUnsafe,
      $executeRaw: executeRaw,
      $transaction: jest.fn((consultas: Promise<unknown>[]) =>
        Promise.all(consultas),
      ),
    } as unknown as PrismaService;
    return {
      repo: new PrismaHistorialNotificacionesRepository(prisma),
      queryRawUnsafe,
    };
  }

  it('toda consulta del historial lleva el filtro por el usuario', async () => {
    const { repo, queryRawUnsafe } = crear();
    queryRawUnsafe
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ total: 0n }]);

    await repo.listarDeUsuario(idUsuario, 20, 40);

    const [lista, conteo] = queryRawUnsafe.mock.calls as [
      string,
      ...unknown[],
    ][];
    expect(lista[0]).toContain('WHERE id_usuario = $1::uuid');
    expect(lista.slice(1)).toEqual([idUsuario, 20, 40]);
    expect(conteo[0]).toContain('WHERE id_usuario = $1::uuid');
    expect(conteo[1]).toBe(idUsuario);
  });

  it('marcar leída solo escribe la primera vez y siempre filtra por usuario', async () => {
    const { repo, queryRawUnsafe } = crear();
    queryRawUnsafe.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    const r = await repo.marcarLeida(idUsuario, 'n-1', new Date());

    expect(r).toBeNull();
    const [update, select] = queryRawUnsafe.mock.calls as [
      string,
      ...unknown[],
    ][];
    expect(update[0]).toContain('leida_en IS NULL');
    expect(update[0]).toContain('id_usuario = $2::uuid');
    expect(select[0]).toContain('id_usuario = $2::uuid');
  });

  it('traduce los errores de la BD a una excepción de persistencia con cause', async () => {
    const { repo, queryRawUnsafe } = crear();
    const causa = new Error('conexión');
    queryRawUnsafe.mockRejectedValue(causa);

    await expect(repo.buscarPorId('n-1')).rejects.toMatchObject({
      codigo: 'HISTORIAL_NO_DISPONIBLE',
      cause: causa,
    });
  });

  describe('traducción de errores de la BD', () => {
    const errorSql = (code: string) =>
      new Prisma.PrismaClientKnownRequestError('falla', {
        code: 'P2010',
        clientVersion: 'test',
        meta: { code },
      });

    it.each([
      ['NT409', 'HISTORIAL_TRANSICION_INVALIDA'],
      ['NT422', 'HISTORIAL_DATOS_INVALIDOS'],
      ['23503', 'HISTORIAL_DATOS_INVALIDOS'],
      ['23514', 'HISTORIAL_DATOS_INVALIDOS'],
      ['08006', 'HISTORIAL_NO_DISPONIBLE'],
    ])('%s se traduce a %s conservando cause', async (sqlstate, codigo) => {
      const { repo, queryRawUnsafe } = crear();
      const causa = errorSql(sqlstate);
      queryRawUnsafe.mockRejectedValue(causa);

      await expect(repo.buscarPorId('n-1')).rejects.toMatchObject({
        codigo,
        cause: causa,
      });
    });
  });

  it('si el INSERT no inserta y no hay fila propia, falla sin exponer lo ajeno', async () => {
    const { repo, queryRawUnsafe } = crear();
    queryRawUnsafe.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    await expect(
      repo.registrar({
        idNotificacion: 'n-1',
        idUsuario,
        evento: 'INACTIVIDAD_DIARIA',
        idEvento: '2026-12-14',
      } as never),
    ).rejects.toMatchObject({ codigo: 'HISTORIAL_NO_DISPONIBLE' });
    const [, select] = queryRawUnsafe.mock.calls as [string, ...unknown[]][];
    expect(select[0]).toContain('WHERE id_usuario = $1::uuid');
  });
});
