import { Logger } from '@nestjs/common';
import type { PrismaService } from '../../../../../prisma/prisma.service';
import { RegistroBitacora } from '../../domain/entities/registro-bitacora.entity';
import { TipoEventoNarrativo } from '../../domain/enums/tipo-evento-narrativo.enum';
import { GamificacionNoDisponibleException } from '../../domain/repositories/gamificacion-no-disponible.exception';
import { PrismaBitacoraNarrativaRepository } from './prisma-bitacora-narrativa.repository';

const ANA = '3f6c1a52-8c0e-4a1d-9a55-0d8f9d0a7b11';
const fecha = new Date('2026-12-19T15:00:00.000Z');
const fila = {
  id_registro: ANA,
  tipo_evento: 'AVANCE_CAPITULO',
  id_usuario: ANA,
  id_recurso_narrativo: ANA,
  estado_anterior: null,
  estado_nuevo: { fase: 'CIERRE' },
  id_sesion: null,
  marca_temporal: fecha,
  fecha_registro: fecha,
};

describe('PrismaBitacoraNarrativaRepository (RF-119)', () => {
  const bitacora = {
    createMany: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
  };
  const repositorio = new PrismaBitacoraNarrativaRepository({
    bitacora,
  } as unknown as PrismaService);
  const registro = new RegistroBitacora({
    idRegistro: ANA,
    tipoEvento: TipoEventoNarrativo.AVANCE_CAPITULO,
    idUsuario: ANA,
    idRecursoNarrativo: ANA,
    estadoAnterior: null,
    estadoNuevo: { fase: 'CIERRE' },
    idSesion: null,
    marcaTemporal: fecha,
    fechaRegistro: fecha,
  });

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    bitacora.createMany.mockReset().mockResolvedValue({ count: 1 });
    bitacora.findMany.mockReset().mockResolvedValue([fila]);
    bitacora.count.mockReset().mockResolvedValue(1);
  });

  it('inserta sin duplicar y deja la fecha de registro a la base', async () => {
    await repositorio.insertar(registro);

    expect(bitacora.createMany).toHaveBeenCalledWith({
      data: [
        {
          id_registro: ANA,
          tipo_evento: 'AVANCE_CAPITULO',
          id_usuario: ANA,
          id_recurso_narrativo: ANA,
          estado_anterior: undefined,
          estado_nuevo: { fase: 'CIERRE' },
          id_sesion: null,
          marca_temporal: fecha,
        },
      ],
      skipDuplicates: true,
    });
  });

  it('lista solo lo del estudiante, filtrado y paginado', async () => {
    const pagina = await repositorio.listarDeEstudiante(ANA, {
      tipoEvento: TipoEventoNarrativo.AVANCE_CAPITULO,
      desde: fecha,
      hasta: fecha,
      offset: 20,
      limit: 10,
    });

    const where = {
      tipo_evento: 'AVANCE_CAPITULO',
      marca_temporal: { gte: fecha, lte: fecha },
      id_usuario: ANA,
    };
    expect(bitacora.findMany).toHaveBeenCalledWith({
      where,
      orderBy: [{ marca_temporal: 'desc' }, { id_registro: 'desc' }],
      skip: 20,
      take: 10,
    });
    expect(bitacora.count).toHaveBeenCalledWith({ where });
    expect(pagina).toEqual({ total: 1, registros: [registro] });
  });

  it('los cambios de Brisa no se pueden pedir de otro tipo', async () => {
    await repositorio.listarGestionBrisa({
      tipoEvento: TipoEventoNarrativo.AVANCE_CAPITULO,
      offset: 0,
      limit: 20,
    });

    expect(bitacora.count).toHaveBeenCalledWith({
      where: { tipo_evento: 'GESTION_RECURSO_BRISA' },
    });
  });

  it.each([
    ['insertar', () => repositorio.insertar(registro), bitacora.createMany],
    [
      'listar Brisa',
      () => repositorio.listarGestionBrisa({ offset: 0, limit: 1 }),
      bitacora.findMany,
    ],
  ])('si la base falla al %s responde degradado', async (_c, accion, mock) => {
    mock.mockRejectedValue(new Error('sin base'));

    await expect(accion()).rejects.toThrow(GamificacionNoDisponibleException);
  });
});
