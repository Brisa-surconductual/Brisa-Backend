import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  type DatosDiarioSeguimiento,
  type DatosDiarioSeguimientoRepository,
  type EntradaSeguimientoDiario,
  type MetricasSeguimientoDiario,
  type SolicitudSeguimientoDiario,
} from '../../domain/repositories/datos-diario-seguimiento.repository';
import { listarMetricasSemanalesDiario } from './listar-metricas-semanales-diario';

type LecturaMetricas = Pick<
  DatosDiarioSeguimiento,
  | 'metricas'
  | 'metricas_semanales'
  | 'metricas_vigentes'
  | 'entradas_sin_reflejo_en_metricas'
>;

@Injectable()
export class PrismaDatosDiarioSeguimientoRepository implements DatosDiarioSeguimientoRepository {
  private readonly logger = new Logger(
    PrismaDatosDiarioSeguimientoRepository.name,
  );

  constructor(private readonly prisma: PrismaService) {}

  async consultar(
    solicitud: SolicitudSeguimientoDiario & { idUsuario: string },
  ): Promise<DatosDiarioSeguimiento | null> {
    try {
      return await this.prisma.$transaction(
        (tx) => this.consultarDatos(tx, solicitud),
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
    } catch {
      try {
        await this.auditar(this.prisma, solicitud, 'FALLIDA', {
          motivo: 'DIARIO_SEGUIMIENTO_NO_DISPONIBLE',
        });
      } catch {
        this.logger.error(
          'No se pudo auditar el fallo de exposición del diario.',
        );
      }
      throw new ServiceUnavailableException({
        status: 503,
        codigo: 'DIARIO_SEGUIMIENTO_NO_DISPONIBLE',
        mensaje: 'Los datos del diario no están disponibles temporalmente.',
      });
    }
  }

  async auditarRechazo(
    solicitud: SolicitudSeguimientoDiario,
    motivo: 'MODULO_NO_AUTORIZADO' | 'DIARIO_CONSULTA_INVALIDA',
  ): Promise<void> {
    try {
      await this.auditar(this.prisma, solicitud, 'DENEGADA', { motivo });
    } catch {
      this.logger.error(
        'No se pudo auditar una solicitud de exposición rechazada.',
      );
    }
  }

  private async consultarDatos(
    tx: Prisma.TransactionClient,
    solicitud: SolicitudSeguimientoDiario & { idUsuario: string },
  ): Promise<DatosDiarioSeguimiento | null> {
    const { idUsuario, periodo } = solicitud;
    const [permiso] = await tx.$queryRaw<{ autorizado: boolean }[]>`
      SELECT diario.consentimiento_vigente(${idUsuario}::uuid) AS autorizado
    `;
    if (!permiso.autorizado) {
      await this.auditar(tx, solicitud, 'DENEGADA', {
        motivo: 'DIARIO_CONSENTIMIENTO_NO_VIGENTE',
      });
      return null;
    }

    const [rango] = await tx.$queryRaw<
      { inicio: string; fin: string; ajustado: boolean }[]
    >`
      SELECT to_char(COALESCE(greatest(${periodo.fecha_inicio}::date, (a.fecha_inicio_usuario AT TIME ZONE 'America/Bogota')::date),
                     (u.fecha_registro AT TIME ZONE 'America/Bogota')::date), 'YYYY-MM-DD') AS inicio,
        to_char(COALESCE(${periodo.fecha_fin}::date,
                     (CURRENT_TIMESTAMP AT TIME ZONE 'America/Bogota')::date), 'YYYY-MM-DD') AS fin,
        COALESCE(${periodo.fecha_inicio}::date < (a.fecha_inicio_usuario AT TIME ZONE 'America/Bogota')::date, false) AS ajustado
      FROM usuario.usuarios u
      LEFT JOIN cronograma.cronogramas_usuario a ON a.id_usuario = u.id_usuario
      WHERE u.id_usuario = ${idUsuario}::uuid
    `;
    const entradas =
      rango.inicio <= rango.fin
        ? await tx.$queryRaw<
            (Omit<EntradaSeguimientoDiario, 'fecha_hora_registro'> & {
              fecha_hora_registro: Date;
            })[]
          >`
          SELECT id_entrada, codigo_estado, nivel_deseo_consumo, deseo_no_seguro, fecha_hora_registro
          FROM diario.datos_para_seguimiento(${idUsuario}::uuid, ${rango.inicio}::date, ${rango.fin}::date)
          ORDER BY fecha_hora_registro, id_entrada
        `
        : [];
    const indice = await tx.$queryRaw<
      DatosDiarioSeguimiento['indice_actividad_binaria']
    >`
      SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, actividad
      FROM diario.indice_actividad_binaria(${idUsuario}::uuid, ${rango.inicio}::date, ${rango.fin}::date)
      ORDER BY fecha
    `;
    const metricas = await this.leerMetricas(tx, idUsuario, rango);

    await this.auditar(
      tx,
      solicitud,
      metricas.metricas === null ? 'PARCIAL' : 'EXITOSA',
      {
        periodo_efectivo: { fecha_inicio: rango.inicio, fecha_fin: rango.fin },
        categorias_retornadas:
          metricas.metricas === null
            ? ['DATOS_ESTRUCTURADOS']
            : ['DATOS_ESTRUCTURADOS', 'METRICAS_ACTIVIDAD'],
        numero_entradas_retornadas: entradas.length,
      },
    );

    return {
      version: 'M02_DIARIO_v1.0',
      entradas: entradas.map((fila) => ({
        ...fila,
        fecha_hora_registro: fila.fecha_hora_registro.toISOString(),
      })),
      indice_actividad_binaria: indice,
      ...metricas,
      ...(rango.ajustado && {
        periodo_ajustado: true,
        periodo_inicio_efectivo: rango.inicio,
      }),
    };
  }

  private async leerMetricas(
    tx: Prisma.TransactionClient,
    idUsuario: string,
    rango: { inicio: string; fin: string },
  ): Promise<LecturaMetricas> {
    await tx.$executeRaw`SAVEPOINT metricas_seguimiento`;
    try {
      const [fila] = await tx.$queryRaw<
        (Omit<MetricasSeguimientoDiario, 'marca_temporal_calculo'> & {
          marca_temporal_calculo: Date | null;
          metricas_vigentes: boolean;
          entradas_sin_reflejo_en_metricas: number;
        })[]
      >`
        SELECT COALESCE(m.total_dias_activos, 0) AS total_dias_activos,
          COALESCE(m.racha_activa, 0) AS racha_activa,
          COALESCE(m.racha_maxima_historica, 0) AS racha_maxima_historica,
          v.marca_temporal_calculo, COALESCE(m.calculo_completo, false) AS calculo_completo,
          v.metricas_vigentes, v.entradas_sin_reflejo_en_metricas
        FROM diario.estado_vigencia_metricas(${idUsuario}::uuid) v
        LEFT JOIN diario.metricas_actividad_usuario m ON m.id_usuario = ${idUsuario}::uuid
      `;
      const semanales =
        rango.inicio <= rango.fin
          ? await listarMetricasSemanalesDiario(tx, idUsuario, rango)
          : [];
      const {
        metricas_vigentes,
        entradas_sin_reflejo_en_metricas,
        ...actividad
      } = fila;
      const resultado = {
        metricas: {
          ...actividad,
          marca_temporal_calculo:
            actividad.marca_temporal_calculo?.toISOString() ?? null,
        },
        metricas_semanales: semanales,
        metricas_vigentes,
        entradas_sin_reflejo_en_metricas,
      };
      await tx.$executeRaw`RELEASE SAVEPOINT metricas_seguimiento`;
      return resultado;
    } catch {
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT metricas_seguimiento`;
      await tx.$executeRaw`RELEASE SAVEPOINT metricas_seguimiento`;
      this.logger.warn('No se pudieron leer las métricas para Seguimiento.');
      return {
        metricas: null,
        metricas_semanales: [],
        metricas_vigentes: false,
        entradas_sin_reflejo_en_metricas: null,
      };
    }
  }

  private async auditar(
    db: Pick<Prisma.TransactionClient, '$executeRaw'>,
    solicitud: SolicitudSeguimientoDiario,
    resultado: 'EXITOSA' | 'PARCIAL' | 'DENEGADA' | 'FALLIDA',
    detalle: Record<string, unknown>,
  ): Promise<void> {
    const datos = JSON.stringify({
      id_modulo_solicitante: solicitud.idModulo,
      periodo_solicitado: solicitud.periodo,
      resultado,
      ...detalle,
    });
    await db.$executeRaw`
      INSERT INTO diario.auditoria_entradas (tipo_evento, id_usuario, detalle)
      VALUES ('EXPOSICION_SEGUIMIENTO', ${solicitud.idUsuario}::uuid, ${datos}::jsonb)
    `;
  }
}
