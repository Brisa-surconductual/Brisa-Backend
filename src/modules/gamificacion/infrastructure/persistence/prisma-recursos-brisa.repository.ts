import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import type { ActorAuditoria } from '../../../../shared/application/ports/auditoria-administrativa.port';
import { PrismaAuditoriaAdministrativaAdapter } from '../../../../shared/infrastructure/persistence/prisma-auditoria-administrativa.adapter';
import { TipoEventoNarrativo } from '../../domain/enums/tipo-evento-narrativo.enum';
import { TipoRecursoBrisa as Tipo } from '../../domain/enums/tipo-recurso-brisa.enum';
import { EstadoRecursoBrisa as Estado } from '../../domain/enums/estado-recurso-brisa.enum';
import type { EtapaBrisa } from '../../domain/enums/etapa-brisa.enum';
import { crearRegistroBitacora } from '../../domain/policies/evento-narrativo.policy';
import {
  comprobarPublicacion,
  ErrorRecurso,
  errorGuardar,
  type Objetos,
  type Pieza,
} from '../../domain/policies/recursos-brisa.policy';
import {
  RecursosBrisaRepository,
  type CambioPieza,
  type RecursoBrisa,
} from '../../domain/repositories/recursos-brisa.repository';

type Tx = Prisma.TransactionClient;
type Fila = Omit<RecursoBrisa, 'version'> & {
  version: number | null;
  id_version: string;
  clave_objeto: string;
  variantes: Objetos | null;
  peso_kb: number;
  texto_alternativo: string | null;
  publicada: boolean;
  id_version_publicada: string | null;
};
const columnas = Prisma.sql`r.id_recurso AS id, r.tipo::text AS tipo, r.id_etapa::text AS etapa,
 r.expresion::text AS expresion, r.nombre, r.uso_sugerido AS uso, r.orden, r.estado::text AS estado,
 r.id_version_publicada, v.id_version, v.version, v.clave_objeto, v.variantes, v.peso_kb,
 v.texto_alternativo, v.fecha_publicacion IS NOT NULL AS publicada`;

function mapear(f: Fila): RecursoBrisa {
  return {
    id: f.id,
    tipo: f.tipo,
    etapa: f.etapa,
    expresion: f.expresion,
    nombre: f.nombre,
    uso: f.uso,
    orden: f.orden,
    estado: f.estado,
    version:
      f.version === null
        ? null
        : {
            id: f.id_version,
            numero: f.version,
            clave: f.clave_objeto,
            variantes: f.variantes ?? {},
            pesoKb: f.peso_kb,
            texto: f.texto_alternativo,
            publicada: f.publicada,
          },
  };
}

@Injectable()
export class PrismaRecursosBrisaRepository implements RecursosBrisaRepository {
  private readonly logger = new Logger(PrismaRecursosBrisaRepository.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: PrismaAuditoriaAdministrativaAdapter,
  ) {}

  async listar(tipo: Tipo | undefined, diseno: boolean, etapa?: EtapaBrisa) {
    const filas = await this.prisma.$queryRaw<Fila[]>`
      SELECT ${columnas} FROM gamificacion.recurso r
      LEFT JOIN LATERAL (
        SELECT * FROM gamificacion.recurso_version v
        WHERE v.id_recurso=r.id_recurso AND (${diseno} OR v.id_version=r.id_version_publicada)
        ORDER BY v.version DESC LIMIT 1
      ) v ON true
      WHERE (${diseno} OR r.estado='PUBLICADO')
        AND (${tipo ?? null}::text IS NULL OR r.tipo::text=${tipo ?? null})
        AND (${etapa ?? null}::text IS NULL OR r.id_etapa::text=${etapa ?? null})
      ORDER BY r.orden NULLS LAST, r.nombre, r.id_recurso`;
    return filas.map((f) => {
      const recurso = mapear(f);
      if (diseno && recurso.version && !recurso.version.publicada)
        recurso.estado = Estado.BORRADOR;
      return recurso;
    });
  }

  async versiones(id: string) {
    const filas = await this.prisma.$queryRaw<Fila[]>`
      SELECT ${columnas} FROM gamificacion.recurso r JOIN gamificacion.recurso_version v USING(id_recurso)
      WHERE r.id_recurso=${id}::uuid ORDER BY v.version DESC`;
    return filas.map((f) => ({
      ...mapear(f),
      estado:
        f.id_version === f.id_version_publicada && f.estado === Estado.PUBLICADO
          ? Estado.PUBLICADO
          : f.publicada
            ? Estado.ARCHIVADO
            : Estado.BORRADOR,
    }));
  }

  async crearVersion(
    actor: ActorAuditoria,
    pieza: Pieza,
    clave: string,
    variantes: Objetos,
    pesoKb: number,
  ) {
    return this.escribir(actor, async (tx) => {
      const id = await this.localizar(tx, pieza);
      const anterior = await this.actual(tx, id);
      if (
        anterior.tipo !== pieza.tipo ||
        anterior.etapa !== pieza.etapa ||
        anterior.expresion !== pieza.expresion
      )
        throw new ErrorRecurso(
          400,
          'El recurso no coincide con el tipo, la etapa o la expresión.',
        );
      if (variantes.viewBox) {
        const [otro] = await tx.$queryRaw<{ lienzo: string }[]>`
          SELECT variantes->>'viewBox' AS lienzo FROM gamificacion.recurso_version
          WHERE variantes ? 'viewBox' LIMIT 1`;
        if (otro && otro.lienzo !== variantes.viewBox)
          throw new ErrorRecurso(
            422,
            'El viewBox debe coincidir con el lienzo de Brisa.',
          );
      }
      const [v] = await tx.$queryRaw<{ id_version: string; version: number }[]>`
        INSERT INTO gamificacion.recurso_version(id_recurso,version,clave_objeto,variantes,texto_alternativo,peso_kb,creado_por)
        SELECT ${id}::uuid, COALESCE(max(version),0)+1, ${clave}, ${JSON.stringify(variantes)}::jsonb, ${pieza.texto}, ${pesoKb}::int, ${actor.idUsuario}::uuid
        FROM gamificacion.recurso_version WHERE id_recurso=${id}::uuid
        RETURNING id_version,version`;
      const nuevo: RecursoBrisa = {
        ...anterior,
        estado: Estado.BORRADOR,
        version: {
          id: v.id_version,
          numero: v.version,
          clave,
          variantes,
          pesoKb,
          texto: pieza.texto,
          publicada: false,
        },
      };
      await this.registrar(tx, actor, 'CARGAR', anterior, nuevo);
      return nuevo;
    });
  }

  async cambiar(
    actor: ActorAuditoria,
    id: string,
    accion: CambioPieza,
    numero?: number,
  ) {
    return this.escribir(actor, async (tx) => {
      const anterior = await this.actual(tx, id);
      if (accion === 'ARCHIVAR') {
        if (anterior.estado === Estado.ARCHIVADO) return anterior;
        await this.comprobarUso(tx, anterior);
        await tx.$executeRaw`UPDATE gamificacion.recurso SET estado='ARCHIVADO',fecha_actualizacion=now() WHERE id_recurso=${id}::uuid`;
        const nuevo = { ...anterior, estado: Estado.ARCHIVADO };
        await this.registrar(tx, actor, accion, anterior, nuevo);
        return nuevo;
      }
      const [fila] = await tx.$queryRaw<Fila[]>`
        SELECT ${columnas} FROM gamificacion.recurso r JOIN gamificacion.recurso_version v USING(id_recurso)
        WHERE r.id_recurso=${id}::uuid AND (${numero ?? null}::int IS NULL OR v.version=${numero ?? null}::int)
        ORDER BY v.version DESC LIMIT 1`;
      if (!fila)
        throw new ErrorRecurso(404, 'No existe la versión solicitada.');
      const version = mapear(fila).version!;
      if (
        anterior.estado === Estado.PUBLICADO &&
        anterior.version?.id === version.id
      )
        return anterior;
      if (accion === 'RESTAURAR' && !version.publicada)
        throw new ErrorRecurso(
          409,
          'Solo se puede restaurar una versión publicada anteriormente.',
        );
      if (accion === 'PUBLICAR' && version.publicada)
        throw new ErrorRecurso(
          409,
          'Use restaurar para volver a una versión anterior.',
        );
      comprobarPublicacion(
        anterior.tipo,
        version.texto,
        version.pesoKb,
        version.variantes,
      );
      if (anterior.tipo === Tipo.IMAGEN_FIJA_NOTIFICACION) {
        const [otra] = await tx.$queryRaw<
          { id: string }[]
        >`SELECT id_recurso AS id FROM gamificacion.recurso WHERE tipo='IMAGEN_FIJA_NOTIFICACION' AND estado='PUBLICADO' AND id_recurso<>${id}::uuid`;
        if (otra)
          throw new ErrorRecurso(
            409,
            'Ya existe una imagen de notificaciones publicada.',
          );
      }
      await tx.$executeRaw`UPDATE gamificacion.recurso_version SET fecha_publicacion=COALESCE(fecha_publicacion,now()) WHERE id_version=${version.id}::uuid`;
      await tx.$executeRaw`UPDATE gamificacion.recurso SET estado='PUBLICADO',id_version_publicada=${version.id}::uuid,fecha_actualizacion=now() WHERE id_recurso=${id}::uuid`;
      const nuevo = {
        ...anterior,
        estado: Estado.PUBLICADO,
        version: { ...version, publicada: true },
      };
      await this.registrar(tx, actor, accion, anterior, nuevo);
      return nuevo;
    });
  }

  private async localizar(tx: Tx, pieza: Pieza) {
    if (pieza.id) return pieza.id;
    const [existente] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id_recurso AS id FROM gamificacion.recurso
      WHERE tipo::text=${pieza.tipo} AND tipo <> 'ESCENARIO'
        AND id_etapa::text IS NOT DISTINCT FROM ${pieza.etapa}
        AND expresion::text IS NOT DISTINCT FROM ${pieza.expresion}
      ORDER BY (estado='ARCHIVADO'), fecha_creacion LIMIT 1`;
    if (existente) return existente.id;
    const nombre =
      pieza.nombre ??
      (pieza.tipo === Tipo.IMAGEN_FIJA_NOTIFICACION
        ? 'Imagen fija de Brisa'
        : 'Brisa ' + [pieza.etapa, pieza.expresion].filter(Boolean).join(' '));
    const [nuevo] = await tx.$queryRaw<{ id: string }[]>`
      INSERT INTO gamificacion.recurso(tipo,id_etapa,expresion,nombre)
      VALUES (${pieza.tipo}::gamificacion.tipo_recurso_brisa_enum,${pieza.etapa}::gamificacion.etapa_brisa_enum,
        ${pieza.expresion}::gamificacion.expresion_brisa_enum,${nombre}) RETURNING id_recurso AS id`;
    return nuevo.id;
  }

  private async actual(tx: Tx, id: string) {
    const [fila] = await tx.$queryRaw<Fila[]>`
      SELECT ${columnas} FROM gamificacion.recurso r
      LEFT JOIN gamificacion.recurso_version v ON v.id_version=r.id_version_publicada
      WHERE r.id_recurso=${id}::uuid FOR UPDATE OF r`;
    if (!fila) throw new ErrorRecurso(404, 'No existe el recurso solicitado.');
    return mapear(fila);
  }

  private async comprobarUso(tx: Tx, r: RecursoBrisa) {
    if (r.tipo !== Tipo.ACCESORIO && r.tipo !== Tipo.ESCENARIO) return;
    const [uso] = await tx.$queryRaw<{ ocupado: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM gamificacion.recurso_version v JOIN gamificacion.contenido_capitulo c
        ON c.id_version_escenario=v.id_version OR v.id_version=ANY(c.accesorios)
        WHERE v.id_recurso=${r.id}::uuid AND c.estado='PUBLICADO'
        UNION ALL
        SELECT 1 FROM gamificacion.recurso_version v JOIN gamificacion.semana_vivida s
        ON s.id_version_escenario=v.id_version OR v.id_version=ANY(s.accesorios)
        WHERE v.id_recurso=${r.id}::uuid
      ) AS ocupado`;
    if (uso.ocupado)
      throw new ErrorRecurso(
        409,
        'El recurso está usado en una semana publicada.',
      );
  }

  private async escribir(
    actor: ActorAuditoria,
    operacion: (tx: Tx) => Promise<RecursoBrisa>,
  ) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('gamificacion.recursos_brisa'))`;
        const [permiso] = await tx.$queryRaw<{ activo: boolean }[]>`
          SELECT p.activo FROM usuario.permiso_diseno_brisa p JOIN usuario.usuarios u USING(id_usuario)
          WHERE p.id_usuario=${actor.idUsuario}::uuid AND u.rol='ADMINISTRATIVO' AND u.estado_cuenta='ACTIVA'`;
        if (!permiso?.activo)
          throw new ErrorRecurso(
            403,
            'No tiene permisos para gestionar a Brisa.',
          );
        return operacion(tx);
      });
    } catch (error) {
      if (error instanceof ErrorRecurso) throw error;
      const codigo =
        error instanceof Prisma.PrismaClientKnownRequestError
          ? error.code
          : 'ERROR';
      this.logger.error(
        'Falló la transacción de recursos de Brisa (' + codigo + ').',
      );
      throw errorGuardar();
    }
  }

  private async registrar(
    tx: Tx,
    actor: ActorAuditoria,
    accion: string,
    anterior: RecursoBrisa,
    nuevo: RecursoBrisa,
  ) {
    const estado = (r: RecursoBrisa) => ({
      estado_recurso: r.estado,
      ...(r.version && { id_version: r.version.id, version: r.version.numero }),
    });
    const { datos } = crearRegistroBitacora({
      tipo_evento: TipoEventoNarrativo.GESTION_RECURSO_BRISA,
      id_usuario: actor.idUsuario,
      id_sesion: actor.idSesionAutenticacion,
      id_recurso_narrativo: nuevo.id,
      estado_anterior: estado(anterior),
      estado_nuevo: estado(nuevo),
      marca_temporal: new Date().toISOString(),
    });
    await tx.bitacora.create({
      data: {
        id_registro: datos.idRegistro,
        id_usuario: datos.idUsuario,
        id_sesion: datos.idSesion,
        id_recurso_narrativo: datos.idRecursoNarrativo,
        tipo_evento: datos.tipoEvento,
        estado_anterior: datos.estadoAnterior as Prisma.InputJsonObject,
        estado_nuevo: datos.estadoNuevo as Prisma.InputJsonObject,
        marca_temporal: datos.marcaTemporal,
      },
    });
    await this.auditoria.registrarEn(tx, {
      actor,
      accion: 'GESTION_CONTENIDO_NARRATIVO',
      recursoAfectado: 'RECURSO_BRISA',
      idRecurso: nuevo.id,
      idParticipante: null,
      estado: 'EXITOSA',
      detalle: {
        accion,
        tipo: nuevo.tipo,
        version: nuevo.version?.numero ?? null,
        estado: nuevo.estado,
      },
    });
  }
}
