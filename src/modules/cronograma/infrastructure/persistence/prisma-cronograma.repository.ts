import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { Cronograma } from '../../domain/entities/cronograma.entity';
import {
  CronogramaRepository,
  type RangoPlantilla,
} from '../../domain/repositories/cronograma.repository';
import { CronogramaMapper } from '../mappers/cronograma.mapper';
import { CronogramaSinUnidadesTemporalesException } from '../../domain/exeption/cronograma/cronograma-sin-unidades-temporales.exeption';
import { CronogramaSinContenidoProgramadoException } from '../../domain/exeption/cronograma/cronograma-sin-contenido-programado.exeption';

@Injectable()
export class PrismaCronogramaRepository implements CronogramaRepository {
  constructor(private readonly prisma: PrismaService) {}

  async obtenerCronogramas(): Promise<Cronograma[]> {
    const cronogramas = await this.prisma.cronogramas.findMany();
    return cronogramas.map((cronograma) =>
      CronogramaMapper.toDomain(cronograma),
    );
  }

  async obtenerRangosPlantilla(
    idsCronograma: readonly string[],
  ): Promise<ReadonlyMap<string, RangoPlantilla>> {
    if (idsCronograma.length === 0) return new Map();
    const rangos = await this.prisma.unidades_temporales.groupBy({
      by: ['id_cronograma'],
      where: { id_cronograma: { in: [...idsCronograma] } },
      _min: { fecha_inicio: true },
      _max: { fecha_fin: true },
    });
    // Columnas DATE: Prisma las entrega a medianoche UTC.
    const dia = (fecha: Date | null) => fecha?.toISOString().slice(0, 10);
    return new Map(
      rangos.flatMap(({ id_cronograma, _min, _max }) => {
        const inicio = dia(_min.fecha_inicio);
        const fin = dia(_max.fecha_fin);
        return inicio && fin ? [[id_cronograma, { inicio, fin }] as const] : [];
      }),
    );
  }

  async save(cronograma: Cronograma): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.cronogramas.create({
        data: CronogramaMapper.toDomain(cronograma),
      });
    });
  }

  async buscarPorId(id: string): Promise<Cronograma> {
    return this.prisma.cronogramas
      .findFirst({
        where: { id_cronograma: id },
      })
      .then((cronograma) => {
        if (!cronograma) {
          throw new Error('Cronograma no encontrado.');
        }
        return CronogramaMapper.toDomain(cronograma);
      });
  }

  async buscarBaseActiva(): Promise<Cronograma | null> {
    const cronograma = await this.prisma.cronogramas.findFirst({
      where: {
        es_base: true,
        estado: 'ACTIVO',
      },
      orderBy: {
        fecha_activacion: 'desc',
      },
      include: {
        unidades_temporales: {
          select: { _count: { select: { contenidos_cronograma: true } } },
        },
      },
    });

    if (!cronograma) return null;
    // Un base histórico o alterado fuera de la activación tampoco debe asignarse vacío.
    if (cronograma.unidades_temporales.length === 0)
      throw new CronogramaSinUnidadesTemporalesException();
    if (
      cronograma.unidades_temporales.every(
        (unidad) => unidad._count.contenidos_cronograma === 0,
      )
    )
      throw new CronogramaSinContenidoProgramadoException();
    return CronogramaMapper.toDomain(cronograma);
  }

  async existeBaseConfigurado(): Promise<boolean> {
    const total = await this.prisma.cronogramas.count({
      where: { es_base: true },
    });

    return total > 0;
  }
}
