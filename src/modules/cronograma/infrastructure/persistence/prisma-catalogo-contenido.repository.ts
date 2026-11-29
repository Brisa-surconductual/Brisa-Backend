import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  CatalogoContenidoRepository,
  EstadoCatalogoContenido,
} from '../../domain/repositories/catalogo-contenido.repository';
import { ContenidoMapper } from '../mappers/contenido.mapper';

@Injectable()
export class PrismaCatalogoContenidoRepository extends CatalogoContenidoRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }
  async listar(): Promise<EstadoCatalogoContenido[]> {
    // Una sola consulta con relaciones: sin consultas por contenido (N+1).
    const contenidos = await this.prisma.contenidos.findMany({
      orderBy: [{ fecha_creacion: 'desc' }, { id_contenido: 'asc' }],
      include: {
        contenidos_cronograma: {
          // La primera es la programación más antigua, como obtenerPorIdContenido.
          orderBy: [
            { fecha_creacion: 'asc' },
            { id_contenido_cronograma: 'asc' },
          ],
          select: {
            id_contenido_cronograma: true,
            id_cronograma: true,
            unidades_temporales: { select: { nombre_unidad: true } },
            cronogramas: { select: { nombre_cronograma: true, estado: true } },
          },
        },
        recursos_contenido: {
          select: {
            recursos_modulos_destino: {
              select: { modulos_sistema: { select: { activo: true } } },
            },
          },
        },
      },
    });
    return contenidos.map((item) => {
      const [asociacion] = item.contenidos_cronograma;
      return {
        contenido: ContenidoMapper.toDomain(item),
        idAsociacion: asociacion?.id_contenido_cronograma ?? null,
        estadoCronograma: asociacion?.cronogramas.estado ?? null,
        nombreUnidadTemporal:
          asociacion?.unidades_temporales.nombre_unidad ?? null,
        nombreCronograma: asociacion?.cronogramas.nombre_cronograma ?? null,
        idsCronogramasAsociados: [
          ...new Set(
            item.contenidos_cronograma.map(
              (programacion) => programacion.id_cronograma,
            ),
          ),
        ],
        cantidadRecursos: item.recursos_contenido.length,
        recursosListos:
          item.recursos_contenido.length > 0 &&
          item.recursos_contenido.every((recurso) =>
            recurso.recursos_modulos_destino.some(
              (destino) => destino.modulos_sistema.activo,
            ),
          ),
      };
    });
  }
}
