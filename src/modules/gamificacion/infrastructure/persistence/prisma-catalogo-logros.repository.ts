import { Injectable, Logger } from '@nestjs/common';
import type { Prisma, logro_version } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import type { ActorAuditoria } from '../../../../shared/application/ports/auditoria-administrativa.port';
import { ExcepcionDominio } from '../../../../shared/domain/exceptions';
import { PrismaAuditoriaAdministrativaAdapter } from '../../../../shared/infrastructure/persistence/prisma-auditoria-administrativa.adapter';
import {
  AlmacenamientoBrisaPort,
  ValidarArchivosBrisaPort,
} from '../../application/ports/archivos-brisa.port';
import { Logro } from '../../domain/entities/logro.entity';
import { LogroVersion } from '../../domain/entities/logro-version.entity';
import { CondicionLogro } from '../../domain/enums/condicion-logro.enum';
import { EstadoLogro } from '../../domain/enums/estado-logro.enum';
import { FaseNarrativa } from '../../domain/enums/fase-narrativa.enum';
import {
  capituloInvalido,
  ErrorLogro,
  faseInvalida,
  prepararLogro,
  type CambioLogro,
} from '../../domain/policies/catalogo-logros.policy';
import {
  CatalogoLogrosRepository,
  type RegistroLogro,
} from '../../domain/repositories/catalogo-logros.repository';
import { versionImagenLogro } from './imagen-logro';

type Tx = Prisma.TransactionClient;
type Fila = logro_version & {
  estado: EstadoLogro;
  id_version_vigente: string;
  creada: Date;
  actualizada: Date;
  id_recurso: string | null;
  clave_objeto: string | null;
};

function mapear(f: Fila): RegistroLogro {
  return {
    logro: new Logro({
      idLogro: f.id_logro,
      estado: f.estado,
      idVersionVigente: f.id_version_vigente,
      fechaCreacion: f.creada,
      fechaActualizacion: f.actualizada,
    }),
    version: new LogroVersion({
      idVersion: f.id_version,
      idLogro: f.id_logro,
      version: f.version,
      nombre: f.nombre,
      descripcion: f.descripcion,
      condicion: f.condicion && CondicionLogro[f.condicion],
      idCapitulo: f.id_capitulo,
      fase: f.id_fase && FaseNarrativa[f.id_fase],
      idVersionRecurso: f.id_version_recurso,
      creadoPor: f.creado_por,
      fechaCreacion: f.fecha_creacion,
    }),
    recurso: f.id_recurso,
    clave: f.clave_objeto,
  };
}

@Injectable()
export class PrismaCatalogoLogrosRepository implements CatalogoLogrosRepository {
  private readonly logger = new Logger(PrismaCatalogoLogrosRepository.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: PrismaAuditoriaAdministrativaAdapter,
    private readonly archivos: AlmacenamientoBrisaPort,
    private readonly validar: ValidarArchivosBrisaPort,
  ) {}

  listar(estado?: EstadoLogro) {
    return this.leer(this.prisma, undefined, false, estado);
  }

  consultar(id: string, historial: boolean) {
    return this.leer(this.prisma, id, historial);
  }

  private async leer(
    tx: Tx,
    id?: string,
    historial = false,
    estado?: EstadoLogro,
  ) {
    const filas = await tx.$queryRaw<Fila[]>`
      SELECT v.*, l.estado, l.id_version_vigente, l.fecha_creacion AS creada,
             l.fecha_actualizacion AS actualizada, r.id_recurso, r.clave_objeto
      FROM gamificacion.logro l
      JOIN gamificacion.logro_version v ON v.id_logro=l.id_logro AND (${historial} OR v.id_version=l.id_version_vigente)
      LEFT JOIN gamificacion.recurso_version r ON r.id_version=v.id_version_recurso
      WHERE (${id ?? null}::uuid IS NULL OR l.id_logro=${id ?? null}::uuid)
        AND (${estado ?? null}::text IS NULL OR l.estado::text=${estado ?? null})
      ORDER BY l.fecha_creacion DESC, l.id_logro, v.version DESC`;
    if (id && !filas.length)
      throw new ErrorLogro('NO_ENCONTRADO', 'El logro narrativo no existe.');
    return filas.map(mapear);
  }

  async guardar(actor: ActorAuditoria, cambio: CambioLogro, id?: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        // Las piezas no pueden archivarse entre su validación y la activación.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('gamificacion.recursos_brisa'))`;
        const anterior = id ? (await this.leer(tx, id))[0] : undefined;
        const previa = anterior?.version.datos;
        const estado =
          cambio.estado ?? anterior?.logro.datos.estado ?? EstadoLogro.BORRADOR;
        const datos = prepararLogro(
          { ...cambio, estado },
          anterior && { ...anterior.version.datos, recurso: anterior.recurso },
        );
        if (
          datos.idCapitulo &&
          !(await tx.capitulo.findUnique({
            where: { id_capitulo: datos.idCapitulo },
            select: { id_capitulo: true },
          }))
        )
          throw new ErrorLogro('NO_PROCESABLE', capituloInvalido);
        if (
          datos.fase &&
          !(await tx.fase.findUnique({
            where: { codigo: datos.fase },
            select: { codigo: true },
          }))
        )
          throw new ErrorLogro('NO_PROCESABLE', faseInvalida);

        const fijada =
          cambio.recurso === undefined
            ? (previa?.idVersionRecurso ?? null)
            : null;
        const imagen =
          datos.recurso &&
          (cambio.recurso !== undefined ||
            (estado === EstadoLogro.ACTIVO &&
              anterior?.logro.datos.estado !== EstadoLogro.ACTIVO))
            ? await versionImagenLogro(
                tx,
                datos.recurso,
                fijada,
                this.archivos,
                this.validar,
              )
            : fijada;
        const editar = Object.keys(cambio).some((campo) => campo !== 'estado');
        if (anterior && !editar && estado === anterior.logro.datos.estado)
          return anterior;
        const idLogro = id ?? (await tx.logro.create({ data: {} })).id_logro;
        const version =
          !previa || editar
            ? await tx.logro_version.create({
                data: {
                  id_logro: idLogro,
                  version: (previa?.version ?? 0) + 1,
                  nombre: datos.nombre,
                  descripcion: datos.descripcion,
                  condicion: datos.condicion,
                  id_capitulo: datos.idCapitulo,
                  id_fase: datos.fase,
                  id_version_recurso: imagen,
                  creado_por: actor.idUsuario,
                },
              })
            : { id_version: previa.idVersion, version: previa.version };
        await tx.logro.update({
          where: { id_logro: idLogro },
          data: {
            estado,
            id_version_vigente: version.id_version,
            fecha_actualizacion: new Date(),
          },
        });
        await this.auditoria.registrarEn(tx, {
          actor,
          accion: 'GESTION_CONTENIDO_NARRATIVO',
          recursoAfectado: 'LOGRO_NARRATIVO',
          idRecurso: idLogro,
          idParticipante: null,
          estado: 'EXITOSA',
          detalle: {
            accion: !previa
              ? 'CREAR_LOGRO'
              : editar
                ? 'EDITAR_LOGRO'
                : estado === EstadoLogro.ACTIVO
                  ? 'ACTIVAR_LOGRO'
                  : 'INACTIVAR_LOGRO',
            estado_anterior: anterior?.logro.datos.estado ?? null,
            estado,
            version: version.version,
            id_version: version.id_version,
          },
        });
        return (await this.leer(tx, idLogro))[0];
      });
    } catch (error) {
      if (error instanceof ExcepcionDominio) throw error;
      this.logger.error(
        'Fallo de persistencia del catálogo de logros: ' +
          (error instanceof Error ? error.name : 'desconocido'),
      );
      throw new ErrorLogro(
        'FALLO_INTERNO',
        'No fue posible guardar el logro narrativo en este momento.',
      );
    }
  }
}
