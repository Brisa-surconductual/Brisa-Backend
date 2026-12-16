import type { PrismaService } from '../../../../../prisma/prisma.service';
import { HistorialNoDisponibleException } from '../../application/ports/historial-progreso.repository';
import { PrismaHistorialProgresoRepository } from './prisma-historial-progreso.repository';

describe('PrismaHistorialProgresoRepository', () => {
  const queryRaw = jest.fn();
  const repositorio = new PrismaHistorialProgresoRepository({
    $queryRaw: queryRaw,
  } as unknown as PrismaService);

  beforeEach(() => queryRaw.mockReset());

  it('lee todas las unidades en una sola consulta', async () => {
    queryRaw.mockResolvedValue([]);
    await repositorio.leer('usuario', ['u1', 'u2', 'u3']);
    expect(queryRaw).toHaveBeenCalledTimes(1);
  });

  it('acota todas las tablas al usuario y no lee texto del diario ni del chat', async () => {
    queryRaw.mockResolvedValue([]);
    await repositorio.leer('usuario-x', []);
    const [partes, ...valores] = queryRaw.mock.calls[0] as [
      TemplateStringsArray,
      ...unknown[],
    ];
    const sql = partes.join('?');
    expect(sql).not.toMatch(/diario\.entradas|contenido_texto|chat\./);
    expect(valores.filter((v) => v === 'usuario-x')).toHaveLength(11);
  });

  it('traduce el fallo de la base de datos conservando la causa', async () => {
    const causa = new Error('conexión');
    queryRaw.mockRejectedValue(causa);
    const error = await repositorio
      .leer('usuario', [])
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HistorialNoDisponibleException);
    expect((error as HistorialNoDisponibleException).cause).toBe(causa);
  });
});
