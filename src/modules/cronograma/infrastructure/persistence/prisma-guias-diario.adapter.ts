import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  GuiasDiarioPort,
  type GuiasUnidadDiario,
} from '../../application/ports/guias-diario.port';
import { UbicacionTemporalUsuarioDtoResponse } from '../../application/dto/cronograma/ubicacion-temporal-usuario.dto-response';
import { CalcularUbicacionTemporalUsuarioUseCase } from '../../application/use-cases/cronograma/calcular-ubicacion-temporal-usuario.use-case';
import { CronogramaSinUnidadesTemporalesException } from '../../domain/exeption/cronograma/cronograma-sin-unidades-temporales.exeption';
import { FechaInicioUsuarioNoRegistradaException } from '../../domain/exeption/cronograma/fecha-inicio-usuario-no-registrada.exception';

interface FilaGuia {
  id_recurso: string;
  texto: string;
}

@Injectable()
export class PrismaGuiasDiarioAdapter implements GuiasDiarioPort {
  constructor(
    private readonly prisma: PrismaService,
    private readonly calcular: CalcularUbicacionTemporalUsuarioUseCase,
  ) {}

  async guiasUnidadActual(
    idUsuario: string,
    fecha: Date,
  ): Promise<GuiasUnidadDiario | null> {
    let ubicacion: UbicacionTemporalUsuarioDtoResponse;
    try {
      ubicacion = await this.calcular.execute(idUsuario, fecha);
    } catch (error) {
      // Sin fecha de inicio o sin unidades no hay semana activa: no hay guías.
      if (
        error instanceof FechaInicioUsuarioNoRegistradaException ||
        error instanceof CronogramaSinUnidadesTemporalesException
      )
        return null;
      throw error;
    }

    const idUnidad = ubicacion.id_unidad_temporal;
    if (!idUnidad || ubicacion.cronograma_finalizado) return null;

    // Recursos de texto con destino Diario de los contenidos de la unidad.
    // Sin límite: el Diario recorta con su parámetro max_guias_visualizar.
    const filas = await this.prisma.$queryRaw<FilaGuia[]>`
      SELECT recurso.id_recurso, btrim(recurso.texto_contenido) AS texto
      FROM cronograma.contenidos_cronograma contenido
      JOIN cronograma.recursos_contenido recurso
        ON recurso.id_contenido = contenido.id_contenido
      JOIN cronograma.recursos_modulos_destino destino
        ON destino.id_recurso = recurso.id_recurso
      JOIN cronograma.modulos_sistema modulo
        ON modulo.id_modulo = destino.id_modulo
      WHERE contenido.id_cronograma = ${ubicacion.id_cronograma}::uuid
        AND contenido.id_unidad_temporal = ${idUnidad}::uuid
        AND recurso.tipo_recurso = 'TEXTO'
        AND btrim(coalesce(recurso.texto_contenido, '')) <> ''
        AND modulo.codigo_modulo = 'DIARIO'
        AND modulo.activo
      ORDER BY contenido.orden_contenido NULLS LAST, recurso.orden_bloque, recurso.id_recurso
    `;

    return {
      idUnidadTemporal: idUnidad,
      nombreUnidad: ubicacion.nombre_unidad,
      guias: filas.map((fila) => ({
        idRecurso: fila.id_recurso,
        texto: fila.texto,
      })),
    };
  }
}
