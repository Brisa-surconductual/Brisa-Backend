import { Injectable } from '@nestjs/common';
import { LineaBaseConsumoPort } from '../../../../usuarios/application/ports/linea-base-consumo.port';
import { diaColombia } from '../../../domain/consumo/frecuencia-consumo.calculador';
import {
  LogrosEvaluador,
  VERSION_LOGROS,
  type MomentoLogro,
} from '../../../domain/progreso/logros.evaluador';
import { umbralEntradaConsolidado } from '../../../domain/progreso/nivel-progreso.clasificador';
import type {
  CalculadorIndicadores,
  Indicador,
  ResultadoCalculo,
} from '../../ports/calculador-indicadores';
import { ParametrosVigentesPort } from '../../ports/parametros-vigentes.port';
import { ProgresoRepository } from '../../ports/progreso.repository';
import { UnidadesConsumoService } from '../../services/unidades-consumo.service';

export interface EvaluacionLogros {
  evaluados: string[];
  nuevos: string[];
}

/**
 * RF-72 v1.3: LOG-01 y LOG-04 se evalúan tras cada sesión o entrada del diario
 * (como calculador del motor) y los seis al cerrar la unidad. Un logro se
 * registra una sola vez por estudiante, venga de donde venga.
 */
@Injectable()
export class EvaluarLogrosUseCase implements CalculadorIndicadores {
  readonly indicadores = ['LOGROS'] as const;

  constructor(
    private readonly repositorio: ProgresoRepository,
    private readonly parametros: ParametrosVigentesPort,
    private readonly lineaBase: LineaBaseConsumoPort,
    private readonly unidades: UnidadesConsumoService,
  ) {}

  /** Momento EVENTO: la unidad que contiene hoy, con los valores provisionales vigentes. */
  async calcular(
    idUsuario: string,
    _solicitados: Indicador[],
    ahora: Date,
  ): Promise<ResultadoCalculo> {
    const hoy = diaColombia(ahora);
    const unidades = await this.unidades.listar(idUsuario, ahora);
    const actual = unidades.find((u) => u.inicio <= hoy && hoy <= u.fin);
    const r = await this.evaluar(idUsuario, 'EVENTO', {
      idUnidad: actual?.id_unidad_temporal ?? null,
      sinParticipacion: false,
      puntaje: null,
      ahora,
    });
    return {
      indicadores: [
        {
          indicador: 'LOGROS',
          estado: 'ACTUALIZADO',
          version: VERSION_LOGROS,
          evidencia: { momento: 'EVENTO', logros_nuevos: r.nuevos },
        },
      ],
    };
  }

  /** Momento CIERRE: valores definitivos de la unidad que se cierra. */
  evaluarCierre(
    idUsuario: string,
    idUnidad: string,
    sinParticipacion: boolean,
    puntaje: number | null,
    ahora: Date,
  ): Promise<EvaluacionLogros> {
    return this.evaluar(idUsuario, 'CIERRE', {
      idUnidad,
      sinParticipacion,
      puntaje,
      ahora,
    });
  }

  private async evaluar(
    idUsuario: string,
    momento: MomentoLogro,
    c: {
      idUnidad: string | null;
      sinParticipacion: boolean;
      puntaje: number | null;
      ahora: Date;
    },
  ): Promise<EvaluacionLogros> {
    const [fuentes, base, snapshot] = await Promise.all([
      this.repositorio.fuentesLogros(idUsuario, c.idUnidad),
      this.lineaBase.obtenerFrecuencia(idUsuario),
      this.parametros.obtenerSnapshot(),
    ]);
    const umbral = umbralEntradaConsolidado(snapshot.CLASIFICACION_PROGRESO);
    const logros = LogrosEvaluador({
      momento,
      sinParticipacion: c.sinParticipacion,
      racha_activa: fuentes.racha_activa,
      frecuencia_unidad: fuentes.frecuencia_unidad,
      linea_base: base,
      adherencia_sesiones: fuentes.adherencia_sesiones,
      dias_con_entrada: fuentes.dias_con_entrada,
      puntaje: c.puntaje,
      umbral_puntaje: umbral,
      episodios_unidad: fuentes.episodios_unidad,
      episodios_anterior: fuentes.episodios_anterior,
    });
    const evaluados = logros.map((l) => l.codigo_logro);
    if (logros.length === 0) return { evaluados, nuevos: [] };
    const nuevos = await this.repositorio.registrarLogros(
      idUsuario,
      c.idUnidad,
      logros,
      {
        version_regla: VERSION_LOGROS,
        parametros_usados: { umbral_puntaje: umbral, linea_base: base },
        referencia_datos_fuente: { momento, ...fuentes },
      },
      c.ahora,
    );
    return { evaluados, nuevos };
  }
}
