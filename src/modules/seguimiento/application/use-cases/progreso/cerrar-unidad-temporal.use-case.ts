import { Injectable, Logger } from '@nestjs/common';
import { unidadSinParticipacion } from '../../../domain/progreso/participacion-unidad';
import type { Indicador } from '../../ports/calculador-indicadores';
import {
  CierresUnidadPort,
  type ResultadoCierres,
} from '../../ports/cierres-unidad.port';
import { InteraccionesUsuarioPort } from '../../ports/interacciones-usuario.port';
import {
  ProgresoRepository,
  type UnidadPorCerrar,
} from '../../ports/progreso.repository';
import { UnidadesConsumoService } from '../../services/unidades-consumo.service';
import { CalcularPuntajeProgresoUseCase } from './calcular-puntaje-progreso.use-case';
import { ClasificarNivelProgresoUseCase } from './clasificar-nivel-progreso.use-case';
import { EvaluarLogrosUseCase } from './evaluar-logros.use-case';
import { GenerarRetroalimentacionUseCase } from './generar-retroalimentacion.use-case';

class EtapaFallida extends Error {
  constructor(
    readonly indicador: Indicador,
    cause: unknown,
  ) {
    super('Falló una etapa del cierre', { cause });
  }
}

/**
 * RF-75: cierra cada unidad terminada, en orden, y encadena RF-69 (puntaje),
 * RF-70 (nivel), RF-72 (logros) y RF-74 (retroalimentación). Cada paso es
 * idempotente, así que un reintento solo completa lo que faltó.
 */
@Injectable()
export class CerrarUnidadTemporalUseCase implements CierresUnidadPort {
  private readonly logger = new Logger(CerrarUnidadTemporalUseCase.name);

  constructor(
    private readonly repositorio: ProgresoRepository,
    private readonly unidades: UnidadesConsumoService,
    private readonly interacciones: InteraccionesUsuarioPort,
    private readonly puntaje: CalcularPuntajeProgresoUseCase,
    private readonly nivel: ClasificarNivelProgresoUseCase,
    private readonly logros: EvaluarLogrosUseCase,
    private readonly retroalimentacion: GenerarRetroalimentacionUseCase,
  ) {}

  async registrarDefinitivos(
    idUsuario: string,
    ahora: Date,
  ): Promise<ResultadoCierres> {
    const pendientes = await this.repositorio.unidadesPorCerrar(
      idUsuario,
      ahora,
    );
    const salida: ResultadoCierres = { cerradas: 0, resultados: [] };
    for (const unidad of pendientes) {
      try {
        const seguir = await this.cerrar(idUsuario, unidad, ahora, salida);
        // Se cierra en orden: una unidad sin valores definitivos frena las siguientes.
        if (!seguir) break;
      } catch (cause) {
        const indicador =
          cause instanceof EtapaFallida ? cause.indicador : 'PUNTAJE_PROGRESO';
        this.logger.warn(
          `RF-75: falló ${indicador} en la unidad de orden ${unidad.orden_unidad} (${cause instanceof Error ? cause.name : 'error'}).`,
        );
        salida.resultados.push({
          indicador,
          estado: 'ERROR_CALCULO',
          error: 'FALLO_CALCULO',
          evidencia: { id_unidad_temporal: unidad.id_unidad_temporal },
        });
        break;
      }
    }
    return salida;
  }

  /** `false` si la unidad aún no tiene valores definitivos. */
  private async cerrar(
    idUsuario: string,
    unidad: UnidadPorCerrar,
    ahora: Date,
    salida: ResultadoCierres,
  ): Promise<boolean> {
    const { id_unidad_temporal: idUnidad } = unidad;
    const existente = await this.repositorio.cierreExistente(
      idUsuario,
      idUnidad,
    );
    let nivel = existente?.nivel ?? null;
    let sinParticipacion = existente?.sin_participacion ?? false;
    let puntaje: number | null = null;
    const evidencia = {
      id_unidad_temporal: idUnidad,
      orden_unidad: unidad.orden_unidad,
    };

    if (nivel === null) {
      const fuentes = await this.repositorio.fuentesPuntaje(
        idUsuario,
        idUnidad,
      );
      // RF-75: solo se cierra con tendencia (RF-58) y adherencia (RF-67) definitivas.
      if (fuentes.tendencia === null || fuentes.adherencia === null)
        return false;
      try {
        if (existente === null)
          sinParticipacion = await this.sinParticipacion(
            idUsuario,
            idUnidad,
            ahora,
          );
        const calculado = await this.puntaje.execute(fuentes, sinParticipacion);
        const clasificado = await this.nivel.execute(calculado);
        const nuevo = await this.repositorio.registrarCierre({
          idUsuario,
          idUnidad,
          racha: existente?.racha_al_cierre ?? fuentes.racha_activa,
          sinParticipacion,
          ahora,
          puntaje: calculado,
          nivel: clasificado,
        });
        if (nuevo) salida.cerradas += 1;
        nivel = clasificado.nivel;
        puntaje = calculado.puntaje;
        salida.resultados.push(
          {
            indicador: 'PUNTAJE_PROGRESO',
            estado: 'ACTUALIZADO',
            version: calculado.version_regla,
            evidencia: {
              ...evidencia,
              puntaje,
              causa: calculado.causa,
              sin_participacion: sinParticipacion,
            },
          },
          {
            indicador: 'NIVEL_PROGRESO',
            estado: 'ACTUALIZADO',
            version: clasificado.version_regla,
            evidencia: { ...evidencia, nivel },
          },
        );
      } catch (cause) {
        throw new EtapaFallida('PUNTAJE_PROGRESO', cause);
      }
    } else {
      puntaje = existente?.puntaje ?? null;
    }

    try {
      const evaluacion = await this.logros.evaluarCierre(
        idUsuario,
        idUnidad,
        sinParticipacion,
        puntaje,
        ahora,
      );
      salida.resultados.push({
        indicador: 'LOGROS',
        estado: 'ACTUALIZADO',
        evidencia: {
          ...evidencia,
          momento: 'CIERRE',
          logros_nuevos: evaluacion.nuevos,
        },
      });
    } catch (cause) {
      throw new EtapaFallida('LOGROS', cause);
    }

    try {
      const resultado = await this.retroalimentacion.execute(
        idUsuario,
        idUnidad,
        nivel,
        ahora,
      );
      const sinPlantilla = resultado === 'SIN_PLANTILLA';
      if (sinPlantilla)
        this.logger.warn(
          `RF-74: no hay plantilla vigente para el nivel ${nivel}.`,
        );
      salida.resultados.push({
        indicador: 'RETROALIMENTACION',
        estado: sinPlantilla ? 'DESACTUALIZADO' : 'ACTUALIZADO',
        evidencia: { ...evidencia, resultado },
      });
    } catch (cause) {
      throw new EtapaFallida('RETROALIMENTACION', cause);
    }
    return true;
  }

  /** Ninguna interacción de chat ni de diario mientras la unidad estuvo vigente. */
  private async sinParticipacion(
    idUsuario: string,
    idUnidad: string,
    ahora: Date,
  ): Promise<boolean> {
    const unidades = await this.unidades.listar(idUsuario, ahora);
    const periodo = unidades.find((u) => u.id_unidad_temporal === idUnidad);
    if (!periodo)
      throw new Error('La unidad no está en el cronograma efectivo.');
    const instantes = await this.interacciones.instantesConInteraccion(
      idUsuario,
      periodo.fin_instante,
    );
    return unidadSinParticipacion(
      instantes,
      periodo.inicio_instante,
      periodo.fin_instante,
    );
  }
}
