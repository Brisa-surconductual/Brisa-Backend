import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  ResumenSeguimientoRepository,
  type EstadoDeIndicador,
  type IndicadorDelResumen,
  type LecturaResumen,
  type TipoValorResumen,
} from '../../application/ports/resumen-seguimiento.repository';

/** Todas las consultas filtran por `id_usuario` (RF-81); no hay lectura sin él. */
@Injectable()
export class PrismaResumenSeguimientoRepository implements ResumenSeguimientoRepository {
  constructor(private readonly prisma: PrismaService) {}

  async leer(idUsuario: string): Promise<LecturaResumen> {
    const [tendencia, adherencia, emocional, estados] = await Promise.all([
      this.prisma.$queryRaw<{ valor: string; tipo_valor: TipoValorResumen }[]>`
        SELECT t.tendencia::text AS valor, t.tipo_valor::text AS tipo_valor
        FROM seguimiento.tendencias_consumo t
        JOIN cronograma.unidades_temporales u ON u.id_unidad_temporal = t.id_unidad_temporal
        WHERE t.id_usuario = ${idUsuario}::uuid AND t.tendencia <> 'NO_CALCULADA'
        ORDER BY u.orden_unidad DESC LIMIT 1`,
      this.prisma.$queryRaw<
        { indice: number | null; tipo_valor: TipoValorResumen }[]
      >`
        SELECT a.indice::float8 AS indice, a.tipo_valor::text AS tipo_valor
        FROM seguimiento.adherencia_global a
        JOIN cronograma.unidades_temporales u ON u.id_unidad_temporal = a.id_unidad_temporal
        WHERE a.id_usuario = ${idUsuario}::uuid AND a.indice IS NOT NULL
        ORDER BY u.orden_unidad DESC LIMIT 1`,
      // La etiqueta sale del catálogo del diario (RF-155), nunca del código crudo.
      this.prisma.$queryRaw<{ codigo: string; etiqueta: string }[]>`
        SELECT e.codigo, c.etiqueta
        FROM (
          SELECT d.estado_predominante
          FROM seguimiento.distribuciones_emocionales d
          JOIN cronograma.unidades_temporales u ON u.id_unidad_temporal::text = d.periodo_referencia
          WHERE d.id_usuario = ${idUsuario}::uuid AND d.periodo_agrupacion = 'POR_UNIDAD_CRONOGRAMA'
            AND cardinality(d.estado_predominante) > 0
          ORDER BY u.orden_unidad DESC LIMIT 1
        ) d
        CROSS JOIN LATERAL unnest(d.estado_predominante::text[]) WITH ORDINALITY AS e(codigo, orden)
        JOIN LATERAL (
          SELECT cat.etiqueta FROM diario.catalogo_estado_emocional cat
          WHERE cat.codigo_estado = e.codigo
          ORDER BY cat.activo DESC, cat.version_catalogo DESC LIMIT 1
        ) c ON true
        ORDER BY e.orden`,
      this.prisma.$queryRaw<
        {
          indicador: IndicadorDelResumen;
          estado: EstadoDeIndicador['estado'];
          fecha_ultimo_calculo: Date | null;
        }[]
      >`
        SELECT indicador::text AS indicador, estado::text AS estado,
          fecha_ultimo_calculo_exitoso AS fecha_ultimo_calculo
        FROM seguimiento.estado_indicadores
        WHERE id_usuario = ${idUsuario}::uuid
          AND indicador IN ('TENDENCIA_CONSUMO', 'ADHERENCIA_GLOBAL', 'DISTRIBUCION_EMOCIONAL',
                            'NIVEL_PROGRESO', 'RETROALIMENTACION')`,
    ]);
    return {
      tendencia: tendencia[0] ?? null,
      adherencia: adherencia[0] ?? null,
      emocional,
      estados: Object.fromEntries(
        estados.map(({ indicador, ...resto }) => [indicador, resto]),
      ),
    };
  }
}
