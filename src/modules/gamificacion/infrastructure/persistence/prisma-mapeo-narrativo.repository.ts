import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import type { ActorAuditoria } from '../../../../shared/application/ports/auditoria-administrativa.port';
import { ExcepcionDominio } from '../../../../shared/domain/exceptions';
import { PrismaAuditoriaAdministrativaAdapter } from '../../../../shared/infrastructure/persistence/prisma-auditoria-administrativa.adapter';
import { EstadoMapeo } from '../../domain/enums/estado-mapeo.enum';
import {
  ErrorMapeo,
  prepararMapeo,
  type ContextoMapeo,
  type PropuestaMapeo,
} from '../../domain/policies/mapeo-narrativo.policy';
import { MapeoNarrativoRepository } from '../../domain/repositories/mapeo-narrativo.repository';
import { leerPosiciones } from './secuencia-capitulos';
import { ConsultaMapeoNarrativoAdapter } from './consulta-mapeo-narrativo.adapter';

type Tx = Prisma.TransactionClient;
type Configuracion = ReturnType<typeof prepararMapeo>;

@Injectable()
export class PrismaMapeoNarrativoRepository implements MapeoNarrativoRepository {
  private readonly logger = new Logger(PrismaMapeoNarrativoRepository.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: PrismaAuditoriaAdministrativaAdapter,
    private readonly consulta: ConsultaMapeoNarrativoAdapter,
  ) {}

  consultar() {
    return this.prisma.$transaction((tx) => this.contexto(tx), {
      isolationLevel: 'RepeatableRead',
    });
  }

  async aplicar(propuesta: PropuestaMapeo, actor?: ActorAuditoria) {
    try {
      const resultado = await this.prisma.$transaction(
        async (tx) => {
          if (actor)
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('gamificacion.capitulo'))`;
          const contexto = await this.contexto(tx);
          const configuracion = prepararMapeo(contexto, propuesta);
          if (actor) await this.guardar(tx, configuracion, actor);
          const previas = new Set(
            configuracion.anteriores.map((v) => v.unidad),
          );
          return {
            ...contexto,
            actuales: [
              ...contexto.actuales.filter((v) => !previas.has(v.unidad)),
              ...configuracion.vinculos,
            ],
          };
        },
        { isolationLevel: actor ? 'ReadCommitted' : 'RepeatableRead' },
      );
      if (actor) this.consulta.invalidar();
      return resultado;
    } catch (error) {
      if (error instanceof ExcepcionDominio) throw error;
      this.logger.error(
        'Fallo de persistencia de mapeo en M-06: ' +
          (error instanceof Error ? error.name : 'desconocido'),
      );
      throw new ErrorMapeo(
        'FALLO_INTERNO',
        'No fue posible guardar la configuración del mapeo narrativo en este momento. Intente nuevamente más tarde.',
      );
    }
  }

  private async contexto(tx: Tx): Promise<ContextoMapeo> {
    const unidades = await tx.unidades_temporales.findMany({
      select: {
        id_unidad_temporal: true,
        id_cronograma: true,
        nombre_unidad: true,
        orden_unidad: true,
        tiene_historia: true,
      },
      orderBy: [{ id_cronograma: 'asc' }, { orden_unidad: 'asc' }],
    });
    const posiciones = await leerPosiciones(tx);
    const mapeos = await tx.mapeo.findMany({
      select: {
        id_unidad_temporal: true,
        id_capitulo: true,
        orden_ejecucion: true,
        estado: true,
      },
    });
    return {
      unidades,
      posiciones,
      actuales: mapeos.map((v) => ({
        unidad: v.id_unidad_temporal,
        capitulo: v.id_capitulo,
        orden: v.orden_ejecucion,
        estado: EstadoMapeo[v.estado],
      })),
    };
  }

  private async guardar(
    tx: Tx,
    configuracion: Configuracion,
    actor: ActorAuditoria,
  ) {
    const { cronograma, vinculos, anteriores } = configuracion;
    const porUnidad = new Map(anteriores.map((v) => [v.unidad, v]));
    const vigentes = new Set(vinculos.map((v) => v.unidad));
    const retiradas = anteriores
      .filter((v) => !vigentes.has(v.unidad))
      .map((v) => v.unidad);
    if (retiradas.length)
      await tx.mapeo.deleteMany({
        where: {
          id_cronograma: cronograma,
          id_unidad_temporal: { in: retiradas },
        },
      });

    // Permite mover varios capítulos en la misma operación sin violar la clave intermedia.
    await tx.$executeRaw`SET CONSTRAINTS gamificacion.uq_mapeo_cronograma_capitulo DEFERRED`;
    let cambios = 0;
    for (const v of vinculos) {
      const anterior = porUnidad.get(v.unidad);
      if (
        anterior?.capitulo === v.capitulo &&
        anterior.estado === v.estado &&
        anterior.orden === v.orden
      )
        continue;
      const datos = {
        id_capitulo: v.capitulo,
        orden_ejecucion: v.orden,
        estado: v.estado,
      };
      if (anterior)
        await tx.mapeo.update({
          where: { id_unidad_temporal: v.unidad },
          data: { ...datos, fecha_actualizacion: new Date() },
        });
      else
        await tx.mapeo.create({
          data: {
            ...datos,
            id_cronograma: cronograma,
            id_unidad_temporal: v.unidad,
          },
        });
      cambios++;
    }
    if (!cambios && !retiradas.length) return;
    await this.auditoria.registrarEn(tx, {
      actor,
      accion: 'GESTION_CONTENIDO_NARRATIVO',
      recursoAfectado: 'MAPEO_NARRATIVO',
      idRecurso: cronograma,
      idParticipante: null,
      estado: 'EXITOSA',
      detalle: {
        accion: 'GUARDAR_MAPEO',
        cambios,
        retirados: retiradas.length,
        total: vinculos.length,
      },
    });
  }
}
