import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import type {
  ContextoAuditoriaSeguimiento,
  DatosDiarioSeguimientoRepository,
  DatosLeidosDiario,
  EstadoTitularSeguimiento,
  LecturaSeguimientoDiario,
  MetricasLeidasDiario,
  ResultadoAuditoriaSeguimiento,
} from '../../domain/repositories/datos-diario-seguimiento.repository';
import type {
  ActividadDiariaSeguimiento,
  EntradaSeguimientoDiario,
} from '../../domain/results/datos-diario-seguimiento';
import { listarMetricasSemanalesDiario } from './listar-metricas-semanales-diario';

type Db = Pick<Prisma.TransactionClient, '$queryRaw' | '$executeRaw'>;

@Injectable()
export class PrismaDatosDiarioSeguimientoRepository implements DatosDiarioSeguimientoRepository {
  private readonly logger = new Logger(
    PrismaDatosDiarioSeguimientoRepository.name,
  );

  constructor(private readonly prisma: PrismaService) {}

  async buscarModuloActivo(codigo: string): Promise<string | null> {
    const [fila] = await this.prisma.$queryRaw<{ id_modulo: string }[]>`
      SELECT id_modulo FROM cronograma.modulos_sistema
      WHERE codigo_modulo = ${codigo} AND activo
    `;
    return fila?.id_modulo ?? null;
  }

  async verificarTitular(idUsuario: string): Promise<EstadoTitularSeguimiento> {
    const [fila] = await this.prisma.$queryRaw<
      { estudiante: boolean; vigente: boolean }[]
    >`
      SELECT u.rol::text = 'ESTUDIANTE' AS estudiante,
             diario.consentimiento_vigente(u.id_usuario) AS vigente
      FROM usuario.usuarios u
      WHERE u.id_usuario = ${idUsuario}::uuid
    `;
    if (!fila?.estudiante) return 'NO_ENCONTRADO';
    return fila.vigente ? 'VIGENTE' : 'CONSENTIMIENTO_NO_VIGENTE';
  }

  leer(lectura: LecturaSeguimientoDiario): Promise<DatosLeidosDiario | null> {
    return this.prisma.$transaction((tx) => this.leerEn(tx, lectura), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  }

  async auditarRechazo(
    contexto: ContextoAuditoriaSeguimiento,
    resultado: 'DENEGADA' | 'FALLIDA',
    motivo: string,
  ): Promise<void> {
    try {
      await this.auditar(this.prisma, contexto, resultado, { motivo });
    } catch {
      this.logger.error(
        `No se pudo auditar una solicitud de exposición ${resultado.toLowerCase()} del diario.`,
      );
    }
  }

  private async leerEn(
    tx: Prisma.TransactionClient,
    {
      idUsuario,
      periodo,
      categorias,
      idEntrada,
      auditoria,
    }: LecturaSeguimientoDiario,
  ): Promise<DatosLeidosDiario | null> {
    // Se repite dentro de la transacción: el consentimiento pudo revocarse.
    const [permiso] = await tx.$queryRaw<{ autorizado: boolean }[]>`
      SELECT diario.consentimiento_vigente(${idUsuario}::uuid) AS autorizado
    `;
    if (!permiso.autorizado) return null;

    const [rango] = await tx.$queryRaw<
      { inicio: string; fin: string; ajustado: boolean }[]
    >`
      SELECT to_char(COALESCE(greatest(${periodo.inicio}::date, p.inicio),
                     (u.fecha_registro AT TIME ZONE 'America/Bogota')::date), 'YYYY-MM-DD') AS inicio,
        to_char(COALESCE(${periodo.fin}::date,
                     (CURRENT_TIMESTAMP AT TIME ZONE 'America/Bogota')::date), 'YYYY-MM-DD') AS fin,
        COALESCE(${periodo.inicio}::date < p.inicio, false) AS ajustado
      FROM usuario.usuarios u
      LEFT JOIN cronograma.cronogramas_usuario a ON a.id_usuario = u.id_usuario
      CROSS JOIN LATERAL (
        SELECT (COALESCE(a.fecha_inicio_programa, a.fecha_inicio_usuario) AT TIME ZONE 'America/Bogota')::date AS inicio
      ) p
      WHERE u.id_usuario = ${idUsuario}::uuid
    `;
    const hayPeriodo = rango.inicio <= rango.fin;

    const entradas = categorias.includes('DATOS_ESTRUCTURADOS')
      ? idEntrada || hayPeriodo
        ? await this.entradas(tx, idUsuario, rango, idEntrada)
        : []
      : null;

    let indice: ActividadDiariaSeguimiento[] | null = null;
    let metricas: DatosLeidosDiario['metricas'] = null;
    if (categorias.includes('METRICAS_ACTIVIDAD')) {
      indice = await tx.$queryRaw<ActividadDiariaSeguimiento[]>`
        SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, actividad::integer AS actividad
        FROM diario.indice_actividad_binaria(${idUsuario}::uuid, ${rango.inicio}::date, ${rango.fin}::date)
        ORDER BY fecha
      `;
      metricas = await this.metricas(tx, idUsuario);
    }

    await this.auditar(
      tx,
      auditoria,
      metricas === 'NO_DISPONIBLES' ? 'PARCIAL' : 'EXITOSA',
      {
        periodo_efectivo: { inicio: rango.inicio, fin: rango.fin },
        categorias_retornadas: categorias,
        numero_entradas_retornadas: entradas?.length ?? 0,
        ...(metricas === 'NO_DISPONIBLES' && {
          motivo: 'METRICAS_NO_DISPONIBLES',
        }),
      },
    );

    return {
      periodo: {
        inicio_efectivo: rango.inicio,
        fin_efectivo: rango.fin,
        ajustado: rango.ajustado,
      },
      entradas,
      indice,
      metricas,
    };
  }

  // Sin acceso a contenido_texto: la función SQL solo expone campos estructurados.
  private async entradas(
    tx: Prisma.TransactionClient,
    idUsuario: string,
    rango: { inicio: string; fin: string },
    idEntrada: string | null,
  ): Promise<EntradaSeguimientoDiario[]> {
    // Pedida por id, el período no recorta: la entrada puede ser anterior al programa.
    const inicio = idEntrada ? null : rango.inicio;
    const fin = idEntrada ? null : rango.fin;
    const filas = await tx.$queryRaw<
      (Omit<EntradaSeguimientoDiario, 'fecha_hora_registro'> & {
        fecha_hora_registro: Date;
      })[]
    >`
      SELECT d.id_entrada, d.codigo_estado AS estado_emocional, e.version_catalogo_estado,
             d.nivel_deseo_consumo, d.deseo_no_seguro, d.fecha_hora_registro
      FROM diario.datos_para_seguimiento(${idUsuario}::uuid, ${inicio}::date, ${fin}::date) d
      JOIN diario.entradas e ON e.id_entrada = d.id_entrada
      WHERE ${idEntrada}::uuid IS NULL OR d.id_entrada = ${idEntrada}::uuid
      ORDER BY d.fecha_hora_registro, d.id_entrada
    `;
    return filas.map((fila) => ({
      id_entrada: fila.id_entrada,
      estado_emocional: fila.estado_emocional,
      version_catalogo_estado: fila.version_catalogo_estado,
      nivel_deseo_consumo: fila.nivel_deseo_consumo,
      deseo_no_seguro: fila.deseo_no_seguro,
      fecha_hora_registro: fila.fecha_hora_registro.toISOString(),
    }));
  }

  /** Un fallo del repositorio de métricas no invalida las entradas (RF-51). */
  private async metricas(
    tx: Prisma.TransactionClient,
    idUsuario: string,
  ): Promise<MetricasLeidasDiario | 'NO_DISPONIBLES'> {
    await tx.$executeRaw`SAVEPOINT metricas_seguimiento`;
    try {
      const [fila] = await tx.$queryRaw<
        (Omit<MetricasLeidasDiario, 'marca_temporal_calculo' | 'semanales'> & {
          marca_temporal_calculo: Date | null;
        })[]
      >`
        SELECT COALESCE(m.total_dias_activos, 0) AS total_dias_activos,
          -- RF-50: sin entrada hoy la racha es cero, aunque la fotografía sea anterior.
          CASE WHEN EXISTS (
            SELECT 1 FROM diario.indice_actividad_binaria(
              ${idUsuario}::uuid,
              (CURRENT_TIMESTAMP AT TIME ZONE 'America/Bogota')::date,
              (CURRENT_TIMESTAMP AT TIME ZONE 'America/Bogota')::date
            ) hoy WHERE hoy.actividad = 1
          ) THEN COALESCE(m.racha_activa, 0) ELSE 0 END AS racha_activa,
          COALESCE(m.racha_maxima_historica, 0) AS racha_maxima_historica,
          v.marca_temporal_calculo, COALESCE(m.calculo_completo, false) AS calculo_completo,
          v.metricas_vigentes, v.entradas_sin_reflejo_en_metricas
        FROM diario.estado_vigencia_metricas(${idUsuario}::uuid) v
        LEFT JOIN diario.metricas_actividad_usuario m ON m.id_usuario = ${idUsuario}::uuid
      `;
      const semanales = await listarMetricasSemanalesDiario(tx, idUsuario);
      await tx.$executeRaw`RELEASE SAVEPOINT metricas_seguimiento`;
      return {
        ...fila,
        marca_temporal_calculo:
          fila.marca_temporal_calculo?.toISOString() ?? null,
        semanales,
      };
    } catch {
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT metricas_seguimiento`;
      await tx.$executeRaw`RELEASE SAVEPOINT metricas_seguimiento`;
      this.logger.warn('No se pudieron leer las métricas para Seguimiento.');
      return 'NO_DISPONIBLES';
    }
  }

  private async auditar(
    db: Db,
    contexto: ContextoAuditoriaSeguimiento,
    resultado: ResultadoAuditoriaSeguimiento,
    detalle: Record<string, unknown>,
  ): Promise<void> {
    const datos = JSON.stringify({
      id_modulo_solicitante: contexto.idModulo,
      periodo_solicitado: contexto.periodoSolicitado,
      categorias_solicitadas: contexto.categoriasSolicitadas,
      marca_temporal_exposicion: contexto.marcaTemporalExposicion.toISOString(),
      resultado,
      ...detalle,
    });
    await db.$executeRaw`
      INSERT INTO diario.auditoria_entradas (tipo_evento, id_usuario, detalle)
      VALUES ('EXPOSICION_SEGUIMIENTO', ${contexto.idUsuario}::uuid, ${datos}::jsonb)
    `;
  }
}
