import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { UnidadesConHistoriaPort } from '../../application/ports/unidades-con-historia.port';

@Injectable()
export class PrismaUnidadesConHistoriaAdapter extends UnidadesConHistoriaPort {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  listarUnidadesHistoria() {
    return this.prisma.unidades_temporales.findMany({
      where: { tiene_historia: true },
      select: {
        id_unidad_temporal: true,
        nombre_unidad: true,
        id_cronograma: true,
        orden_unidad: true,
      },
      orderBy: [{ id_cronograma: 'asc' }, { orden_unidad: 'asc' }],
    });
  }

  async existeUnidadConHistoria(): Promise<boolean> {
    const unidad = await this.prisma.unidades_temporales.findFirst({
      where: { tiene_historia: true },
      select: { id_unidad_temporal: true },
    });
    return unidad !== null;
  }

  async cronogramasActivos(idsCronograma: string[]): Promise<string[]> {
    if (idsCronograma.length === 0) return [];
    const activos = await this.prisma.cronogramas.findMany({
      where: { id_cronograma: { in: idsCronograma }, estado: 'ACTIVO' },
      select: { id_cronograma: true },
    });
    return activos.map((c) => c.id_cronograma);
  }
}
