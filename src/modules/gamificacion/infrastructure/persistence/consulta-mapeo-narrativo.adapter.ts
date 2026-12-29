import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { ConsultaMapeoNarrativoPort } from '../../application/ports/consulta-mapeo-narrativo.port';

const VIGENCIA_MS = 30_000;

@Injectable()
export class ConsultaMapeoNarrativoAdapter implements ConsultaMapeoNarrativoPort {
  private cache = new Map<string, { capitulo: string | null; vence: number }>();

  constructor(private readonly prisma: PrismaService) {}

  invalidar() {
    this.cache = new Map();
  }

  async resolver(idUnidad: string, idUsuario: string) {
    // La historia del estudiante se consulta siempre y nunca se comparte en caché.
    const vivida = await this.prisma.semana_vivida.findFirst({
      where: { id_usuario: idUsuario, id_unidad_temporal: idUnidad },
      select: { id_capitulo: true },
      orderBy: { fecha_inicio: 'desc' },
    });
    if (vivida) return vivida.id_capitulo;

    const cache = this.cache;
    const vigente = cache.get(idUnidad);
    if (vigente && vigente.vence > Date.now()) return vigente.capitulo;
    const mapeo = await this.prisma.mapeo.findFirst({
      where: {
        id_unidad_temporal: idUnidad,
        estado: 'ACTIVO',
        capitulo: { contenido_capitulo: { estado: 'PUBLICADO' } },
        unidades_temporales: { tiene_historia: true },
      },
      select: { id_capitulo: true },
    });
    const capitulo = mapeo?.id_capitulo ?? null;
    if (cache.size >= 1000) cache.clear();
    cache.set(idUnidad, { capitulo, vence: Date.now() + VIGENCIA_MS });
    return capitulo;
  }
}
