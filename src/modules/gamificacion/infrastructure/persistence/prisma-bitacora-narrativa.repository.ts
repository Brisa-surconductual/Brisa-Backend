import { Injectable } from '@nestjs/common';
import type { bitacora, Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { RegistroBitacora } from '../../domain/entities/registro-bitacora.entity';
import { TipoEventoNarrativo } from '../../domain/enums/tipo-evento-narrativo.enum';
import {
  BitacoraNarrativaRepository,
  type FiltroHistorial,
  type PaginaHistorial,
} from '../../domain/repositories/bitacora-narrativa.repository';
import { PrismaDelEstudianteRepository } from './prisma-del-estudiante.repository';

type Estado = Readonly<Record<string, unknown>> | null;

const aRegistro = (fila: bitacora): RegistroBitacora =>
  new RegistroBitacora({
    idRegistro: fila.id_registro,
    tipoEvento: fila.tipo_evento as TipoEventoNarrativo,
    idUsuario: fila.id_usuario,
    idRecursoNarrativo: fila.id_recurso_narrativo,
    estadoAnterior: fila.estado_anterior as Estado,
    estadoNuevo: fila.estado_nuevo as Estado,
    idSesion: fila.id_sesion,
    marcaTemporal: fila.marca_temporal,
    fechaRegistro: fila.fecha_registro,
  });

const rango = ({ desde, hasta }: FiltroHistorial): Prisma.bitacoraWhereInput =>
  desde || hasta ? { marca_temporal: { gte: desde, lte: hasta } } : {};

/**
 * RF-119: solo inserta y lee. La base impide además cualquier cambio
 * (permisos y disparador de la tabla).
 */
@Injectable()
export class PrismaBitacoraNarrativaRepository
  extends PrismaDelEstudianteRepository
  implements BitacoraNarrativaRepository
{
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async insertar({ datos }: RegistroBitacora): Promise<void> {
    await this.delEstudiante(datos.idUsuario, (filtro) =>
      this.prisma.bitacora.createMany({
        data: [
          {
            id_registro: datos.idRegistro,
            tipo_evento: datos.tipoEvento,
            id_recurso_narrativo: datos.idRecursoNarrativo,
            estado_anterior:
              (datos.estadoAnterior as Prisma.InputJsonObject) ?? undefined,
            estado_nuevo:
              (datos.estadoNuevo as Prisma.InputJsonObject) ?? undefined,
            id_sesion: datos.idSesion,
            marca_temporal: datos.marcaTemporal,
            ...filtro,
          },
        ],
        // Un reintento del mismo evento no duplica.
        skipDuplicates: true,
      }),
    );
  }

  listarDeEstudiante(
    idUsuario: string,
    filtro: FiltroHistorial,
  ): Promise<PaginaHistorial> {
    return this.delEstudiante(idUsuario, (propio) =>
      this.paginar(
        {
          ...(filtro.tipoEvento && { tipo_evento: filtro.tipoEvento }),
          ...rango(filtro),
          ...propio,
        },
        filtro,
      ),
    );
  }

  listarGestionBrisa(filtro: FiltroHistorial): Promise<PaginaHistorial> {
    return this.degradable(() =>
      this.paginar(
        {
          ...rango(filtro),
          tipo_evento: TipoEventoNarrativo.GESTION_RECURSO_BRISA,
        },
        filtro,
      ),
    );
  }

  private async paginar(
    where: Prisma.bitacoraWhereInput,
    { offset, limit }: FiltroHistorial,
  ): Promise<PaginaHistorial> {
    const [total, filas] = await Promise.all([
      this.prisma.bitacora.count({ where }),
      this.prisma.bitacora.findMany({
        where,
        orderBy: [{ marca_temporal: 'desc' }, { id_registro: 'desc' }],
        skip: offset,
        take: limit,
      }),
    ]);
    return { total, registros: filas.map(aRegistro) };
  }
}
