import { Injectable, Logger } from '@nestjs/common';
import type { Prisma, contenido_capitulo } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import type { ActorAuditoria } from '../../../../shared/application/ports/auditoria-administrativa.port';
import { ExcepcionDominio } from '../../../../shared/domain/exceptions';
import { PrismaAuditoriaAdministrativaAdapter } from '../../../../shared/infrastructure/persistence/prisma-auditoria-administrativa.adapter';
import { EstadoCapitulo } from '../../domain/enums/estado-capitulo.enum';
import { EtapaBrisa } from '../../domain/enums/etapa-brisa.enum';
import { ExpresionBrisa } from '../../domain/enums/expresion-brisa.enum';
import { CapituloNoEncontradoException } from '../../domain/exceptions/estructura-narrativa.exceptions';
import { ReglaGamificacionException } from '../../domain/exceptions/regla-gamificacion.exception';
import {
  exigirUnidad,
  validarPublicacion,
  type Semana,
} from '../../domain/policies/contenido-capitulo.policy';
import {
  ContenidoCapituloRepository,
  type VersionSemana,
} from '../../domain/repositories/contenido-capitulo.repository';
import { recursosDeVersiones, versionesElegidas } from './piezas-capitulo';
import { ConsultaMapeoNarrativoAdapter } from './consulta-mapeo-narrativo.adapter';
import { comprobarSecuencia } from './secuencia-capitulos';

type Tx = Prisma.TransactionClient;

class ConflictoSemana extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO';
}

class ErrorGuardarSemana extends ExcepcionDominio {
  readonly tipo = 'FALLO_INTERNO';
  constructor() {
    super(
      'No fue posible guardar el contenido narrativo del capítulo.',
      'ERROR_GUARDAR_CONTENIDO',
    );
  }
}

function version(fila: contenido_capitulo, semana: Semana): VersionSemana {
  return { estado: EstadoCapitulo[fila.estado], version: fila.version, semana };
}

@Injectable()
export class PrismaContenidoCapituloRepository implements ContenidoCapituloRepository {
  private readonly logger = new Logger(PrismaContenidoCapituloRepository.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: PrismaAuditoriaAdministrativaAdapter,
    private readonly consulta: ConsultaMapeoNarrativoAdapter,
  ) {}

  async consultar(id: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const { actual, mapeo } = await this.leer(tx, id);
        if (!actual) return null;
        return version(
          actual,
          await this.semana(tx, actual, mapeo?.id_unidad_temporal ?? null),
        );
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async guardar(id: string, semana: Semana, actor: ActorAuditoria) {
    return this.escribir(async (tx) => {
      const { actual, mapeo } = await this.leer(tx, id);
      exigirUnidad(semana.unidad);
      const unidad = await this.unidad(tx, semana.unidad);
      const asignada = await tx.mapeo.findFirst({
        where: { id_unidad_temporal: semana.unidad },
      });
      if (asignada && asignada.id_capitulo !== id)
        throw new ConflictoSemana(
          'La unidad ya tiene un capítulo asociado.',
          'UNIDAD_OCUPADA',
        );
      if (mapeo && mapeo.id_unidad_temporal !== semana.unidad) {
        const vivida = await tx.semana_vivida.findFirst({
          where: { id_capitulo: id },
          select: { id_semana: true },
        });
        if (mapeo.estado === 'ACTIVO' || vivida)
          throw new ConflictoSemana(
            'El capítulo ya tiene una unidad publicada o vivida.',
            'MAPEO_EN_USO',
          );
      }

      const asignacion = {
        id_unidad_temporal: semana.unidad,
        id_cronograma: unidad.id_cronograma,
      };
      if (!mapeo) {
        await tx.mapeo.create({ data: { ...asignacion, id_capitulo: id } });
      } else if (mapeo.estado !== 'ACTIVO') {
        await tx.mapeo.update({
          where: { id_mapeo: mapeo.id_mapeo },
          data: {
            ...asignacion,
            estado: 'BORRADOR',
            fecha_actualizacion: new Date(),
          },
        });
      }
      await comprobarSecuencia(tx, [id], semana.etapa);
      const piezas = await versionesElegidas(tx, semana);
      const datos = {
        ...piezas,
        titulo: semana.titulo,
        texto_historia: semana.textoHistoria,
        mensaje_terapeutico: semana.mensajeTerapeutico,
        id_etapa: semana.etapa,
        expresion: semana.expresion,
        fecha_actualizacion: new Date(),
      };
      const fila =
        actual?.estado === 'BORRADOR'
          ? await tx.contenido_capitulo.update({
              where: { id_contenido: actual.id_contenido },
              data: datos,
            })
          : await tx.contenido_capitulo.create({
              data: {
                ...datos,
                id_capitulo: id,
                version: (actual?.version ?? 0) + 1,
                creado_por: actor.idUsuario,
              },
            });
      await this.registrar(tx, actor, fila, actual ? 'EDITAR' : 'CREAR');
      return version(fila, semana);
    });
  }

  async publicar(id: string, actor: ActorAuditoria) {
    return this.escribir(async (tx) => {
      const { actual, mapeo } = await this.leer(tx, id);
      const idUnidad = mapeo?.id_unidad_temporal ?? null;
      exigirUnidad(idUnidad);
      await this.unidad(tx, idUnidad);
      if (!actual || actual.estado === 'INACTIVO')
        throw new ConflictoSemana(
          'El capítulo no tiene un borrador para publicar.',
          'SIN_BORRADOR',
        );
      const semana = await this.semana(tx, actual, idUnidad, true);
      validarPublicacion(semana);
      await comprobarSecuencia(tx, [id], semana.etapa);
      if (actual.estado === 'PUBLICADO') return version(actual, semana);

      const fecha = new Date();
      await tx.contenido_capitulo.updateMany({
        where: { id_capitulo: id, estado: 'PUBLICADO' },
        data: { estado: 'INACTIVO', fecha_actualizacion: fecha },
      });
      const fila = await tx.contenido_capitulo.update({
        where: { id_contenido: actual.id_contenido },
        data: {
          estado: 'PUBLICADO',
          fecha_publicacion: fecha,
          fecha_actualizacion: fecha,
        },
      });
      await tx.mapeo.update({
        where: { id_unidad_temporal: idUnidad },
        data: { estado: 'ACTIVO', fecha_actualizacion: fecha },
      });
      await this.registrar(tx, actor, fila, 'PUBLICAR');
      return version(fila, semana);
    });
  }

  async inactivar(id: string, actor: ActorAuditoria) {
    return this.escribir(async (tx) => {
      const { actual, mapeo } = await this.leer(tx, id);
      if (!actual)
        throw new ConflictoSemana(
          'El capítulo no tiene contenido.',
          'SIN_CONTENIDO',
        );
      const semana = await this.semana(
        tx,
        actual,
        mapeo?.id_unidad_temporal ?? null,
      );
      if (actual.estado === 'INACTIVO') return version(actual, semana);
      const fecha = new Date();
      await tx.contenido_capitulo.updateMany({
        where: { id_capitulo: id, estado: { in: ['PUBLICADO', 'BORRADOR'] } },
        data: { estado: 'INACTIVO', fecha_actualizacion: fecha },
      });
      if (mapeo)
        await tx.mapeo.update({
          where: { id_mapeo: mapeo.id_mapeo },
          data: { estado: 'INACTIVO', fecha_actualizacion: fecha },
        });
      const fila = { ...actual, estado: 'INACTIVO' as const };
      await this.registrar(tx, actor, fila, 'INACTIVAR');
      return version(fila, semana);
    });
  }

  private async leer(tx: Tx, id: string) {
    const capitulo = await tx.capitulo.findUnique({
      where: { id_capitulo: id },
      select: {
        mapeo: {
          select: { id_mapeo: true, id_unidad_temporal: true, estado: true },
        },
      },
    });
    if (!capitulo) throw new CapituloNoEncontradoException();
    if (capitulo.mapeo.length > 1)
      throw new ConflictoSemana(
        'El capítulo tiene más de un mapeo. Seleccione el cronograma.',
        'MAPEO_AMBIGUO',
      );
    const actual = await tx.contenido_capitulo.findFirst({
      where: { id_capitulo: id },
      orderBy: { version: 'desc' },
    });
    return { actual, mapeo: capitulo.mapeo[0] };
  }

  private async unidad(tx: Tx, id: string) {
    const unidad = await tx.unidades_temporales.findFirst({
      where: { id_unidad_temporal: id, tiene_historia: true },
      select: { id_cronograma: true },
    });
    if (!unidad)
      throw new ReglaGamificacionException(
        'UNIDAD_SIN_HISTORIA',
        'La unidad temporal no está marcada con historia.',
      );
    return unidad;
  }

  private async semana(
    tx: Tx,
    fila: contenido_capitulo,
    unidad: string | null,
    publicar = false,
  ): Promise<Semana> {
    return {
      unidad,
      titulo: fila.titulo,
      textoHistoria: fila.texto_historia,
      mensajeTerapeutico: fila.mensaje_terapeutico,
      etapa: fila.id_etapa && EtapaBrisa[fila.id_etapa],
      expresion: fila.expresion && ExpresionBrisa[fila.expresion],
      ...(await recursosDeVersiones(
        tx,
        fila.accesorios,
        fila.id_version_escenario,
        publicar,
      )),
    };
  }

  private async registrar(
    tx: Tx,
    actor: ActorAuditoria,
    fila: contenido_capitulo,
    accion: string,
  ) {
    await this.auditoria.registrarEn(tx, {
      actor,
      accion: 'GESTION_CONTENIDO_NARRATIVO',
      recursoAfectado: 'CONTENIDO_CAPITULO',
      idRecurso: fila.id_capitulo,
      idParticipante: null,
      estado: 'EXITOSA',
      detalle: {
        accion,
        id_contenido: fila.id_contenido,
        version: fila.version,
        estado: fila.estado,
      },
    });
  }

  private async escribir(operacion: (tx: Tx) => Promise<VersionSemana>) {
    try {
      const resultado = await this.prisma.$transaction(async (tx) => {
        // Comparte los bloqueos de reordenamiento y archivo de piezas.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('gamificacion.capitulo'))`;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('gamificacion.recursos_brisa'))`;
        return operacion(tx);
      });
      this.consulta.invalidar();
      return resultado;
    } catch (error: unknown) {
      if (error instanceof ExcepcionDominio) throw error;
      this.logger.error(
        'Fallo al guardar contenido de M-06: ' +
          (error instanceof Error ? error.name : 'desconocido'),
      );
      throw new ErrorGuardarSemana();
    }
  }
}
