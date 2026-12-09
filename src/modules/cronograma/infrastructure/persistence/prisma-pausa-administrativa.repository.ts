import { Injectable } from '@nestjs/common';
import { estado_pausa_enum, Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { PausaAdministrativa } from '../../domain/entities/pausa-administrativa.entity';
import { CronogramaUsuarioActivoNoEncontradoException } from '../../domain/exeption/cronograma/cronograma-usuario-activo-no-encontrado.exception';
import { FechaInicioPausaFueraRangoException } from '../../domain/exeption/pausa-administrativa/fecha-inicio-pausa-fuera-rango.exception';
import { FechasPausaInvalidasException } from '../../domain/exeption/pausa-administrativa/fechas-pausa-invalidas.exception';
import { PausaAdministrativaSolapadaException } from '../../domain/exeption/pausa-administrativa/pausa-administrativa-solapada.exception';
import { EstadoCronograma } from '../../domain/enums/estado-cronograma.enum';
import {
  IntervaloPausaRegistrada,
  PausaAdministrativaRepository,
} from '../../domain/repositories/pausa-administrativa.repository';
import {
  CronogramaAsignadoParticipante,
  CronogramaAsignadoUsuario,
} from '../../domain/results/cronograma-asignado-usuario';
import { PausaAdministrativaMapper } from '../mappers/pausa-administrativa.mapper';

interface PausaAdministrativaRow {
  id_pausa: string;
  id_usuario: string;
  id_cronograma_usuario: string;
  fecha_inicio_pausa: Date;
  fecha_fin_pausa: Date;
  motivo_pausa: string;
  id_usuario_administrativo: string;
  fecha_registro: Date;
  estado_pausa: estado_pausa_enum;
}

@Injectable()
export class PrismaPausaAdministrativaRepository implements PausaAdministrativaRepository {
  constructor(private readonly prisma: PrismaService) {}
  listarPausasAdministrativas(): Promise<PausaAdministrativa[]> {
    return this.prisma.pausas_administrativas
      .findMany()
      .then((pausas) =>
        pausas.map((pausa) => PausaAdministrativaMapper.toDomain(pausa)),
      );
  }

  async buscarCronogramaAsignado(
    idUsuario: string,
  ): Promise<CronogramaAsignadoParticipante | null> {
    const usuario = await this.prisma.usuarios.findUnique({
      where: { id_usuario: idUsuario },
      select: {
        rol: true,
        cronogramas_usuario: {
          select: {
            id_cronograma_usuario: true,
            fecha_inicio_usuario: true,
            cronogramas: {
              select: {
                id_cronograma: true,
                nombre_cronograma: true,
                estado: true,
                unidades_temporales: {
                  select: { fecha_inicio: true, fecha_fin: true },
                },
              },
            },
          },
        },
      },
    });

    if (!usuario || usuario.rol !== 'ESTUDIANTE') {
      return null;
    }

    const asignacion = usuario.cronogramas_usuario;
    if (!asignacion) {
      return { idUsuario, cronograma: null };
    }

    return {
      idUsuario,
      cronograma: new CronogramaAsignadoUsuario(
        asignacion.id_cronograma_usuario,
        asignacion.cronogramas.id_cronograma,
        asignacion.cronogramas.nombre_cronograma,
        asignacion.cronogramas.estado as EstadoCronograma,
        asignacion.fecha_inicio_usuario,
        asignacion.cronogramas.unidades_temporales.map((unidad) => ({
          fechaInicio: unidad.fecha_inicio,
          fechaFin: unidad.fecha_fin,
        })),
      ),
    };
  }

  async buscarPausaSolapada(
    idCronogramaUsuario: string,
    fechaInicio: Date,
    fechaFin: Date,
  ): Promise<IntervaloPausaRegistrada | null> {
    const pausa = await this.prisma.pausas_administrativas.findFirst({
      where: {
        id_cronograma_usuario: idCronogramaUsuario,
        estado_pausa: { not: 'ANULADA' },
        fecha_inicio_pausa: { lt: fechaFin },
        fecha_fin_pausa: { gt: fechaInicio },
      },
      orderBy: { fecha_inicio_pausa: 'asc' },
      select: { fecha_inicio_pausa: true, fecha_fin_pausa: true },
    });

    return pausa
      ? {
          fechaInicio: pausa.fecha_inicio_pausa,
          fechaFin: pausa.fecha_fin_pausa,
        }
      : null;
  }

  async crear(pausa: PausaAdministrativa): Promise<PausaAdministrativa> {
    try {
      const creada = await this.prisma.pausas_administrativas.create({
        data: PausaAdministrativaMapper.toPrisma(pausa),
      });

      return PausaAdministrativaMapper.toDomain(creada);
    } catch (error: unknown) {
      this.traducirErrorPersistencia(error);
    }
  }

  async listarPorUsuario(
    idUsuario: string,
    fechaConsulta: Date,
  ): Promise<PausaAdministrativa[]> {
    const filas = await this.prisma.$queryRaw<PausaAdministrativaRow[]>(
      Prisma.sql`
        SELECT *
        FROM cronograma.fn_historial_pausas_administrativas_usuario(
          ${idUsuario}::uuid,
          ${fechaConsulta}::timestamptz
        )
      `,
    );

    return filas.map((fila) => PausaAdministrativaMapper.toDomain(fila));
  }

  async anular(
    idUsuario: string,
    idPausa: string,
  ): Promise<PausaAdministrativa | null> {
    await this.prisma.pausas_administrativas.updateMany({
      where: {
        id_pausa: idPausa,
        id_usuario: idUsuario,
        estado_pausa: { not: 'ANULADA' },
      },
      data: { estado_pausa: 'ANULADA' },
    });

    const pausa = await this.prisma.pausas_administrativas.findFirst({
      where: {
        id_pausa: idPausa,
        id_usuario: idUsuario,
      },
    });

    return pausa ? PausaAdministrativaMapper.toDomain(pausa) : null;
  }

  private traducirErrorPersistencia(error: unknown): never {
    const detalle = this.obtenerDetalle(error);

    if (
      detalle.includes('ex_pausa_sin_solape') ||
      detalle.includes('conflicting key value violates exclusion constraint')
    ) {
      throw new PausaAdministrativaSolapadaException().conCausa(error);
    }

    if (
      detalle.includes('ck_pausa_fechas') ||
      detalle.includes(
        'fecha de finalización de la pausa no puede ser anterior',
      )
    ) {
      throw new FechasPausaInvalidasException().conCausa(error);
    }

    if (
      detalle.includes('fecha de inicio de la pausa debe encontrarse dentro')
    ) {
      throw new FechaInicioPausaFueraRangoException().conCausa(error);
    }

    if (
      detalle.includes('trg_pausa_validar_rango') ||
      detalle.includes('no tiene un cronograma activo asignado') ||
      this.esErrorPrisma(error, 'P2003')
    ) {
      throw new CronogramaUsuarioActivoNoEncontradoException().conCausa(error);
    }

    throw error;
  }

  private esErrorPrisma(error: unknown, codigo: string): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === codigo
    );
  }

  private obtenerDetalle(error: unknown): string {
    if (typeof error !== 'object' || error === null) {
      return '';
    }

    const errorPrisma = error as {
      message?: string;
      meta?: unknown;
      cause?: unknown;
    };

    return [
      errorPrisma.message,
      this.serializar(errorPrisma.meta),
      this.serializar(errorPrisma.cause),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
  }

  private serializar(valor: unknown): string {
    if (valor === undefined || valor === null) {
      return '';
    }

    try {
      return typeof valor === 'string' ? valor : JSON.stringify(valor);
    } catch {
      return 'valor no serializable';
    }
  }
}
