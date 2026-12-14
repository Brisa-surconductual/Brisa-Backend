import { DatosDiarioSeguimientoNoDisponibleException } from '../ports/fallos-persistencia-diario';
import { Injectable } from '@nestjs/common';
import {
  CronogramaUbicacionPort,
  type UnidadEfectivaUsuario,
} from '../../../cronograma/application/ports/cronograma-ubicacion.port';
import {
  DatosDiarioSeguimientoRepository,
  type ContextoAuditoriaSeguimiento,
  type DatosLeidosDiario,
  type MetricasLeidasDiario,
} from '../../domain/repositories/datos-diario-seguimiento.repository';
import {
  MODULO_ORIGEN_DATOS_DIARIO,
  VERSION_DATOS_DIARIO,
  type DatosDiarioSeguimiento,
  type MetricasActividadSeguimiento,
  type UnidadReferenciaSeguimiento,
} from '../../domain/results/datos-diario-seguimiento';
import {
  DatosDiarioSeguimientoException,
  MENSAJE_METRICAS_NO_DISPONIBLES,
  MENSAJE_METRICAS_SIN_CALCULO,
  type CodigoDatosDiarioSeguimiento,
} from '../exceptions/datos-diario-seguimiento.exception';
import {
  validarSolicitudSeguimiento,
  type ConsultaSeguimientoDiario,
  type EntradaSolicitudSeguimiento,
} from '../validators/solicitud-seguimiento';

export const CODIGO_MODULO_SEGUIMIENTO = 'SEGUIM';

export interface ModuloSolicitante {
  /** null si el módulo no está registrado o está inactivo. */
  id: string | null;
  codigo: string;
}

const fechaColombia = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * RF-51: arma la exposición del diario para M-05. Comprueba en orden módulo,
 * solicitud, usuario, consentimiento y unidad; toda solicitud queda auditada.
 */
@Injectable()
export class ConsultarDatosDiarioSeguimientoUseCase {
  constructor(
    private readonly datos: DatosDiarioSeguimientoRepository,
    private readonly cronograma: CronogramaUbicacionPort,
  ) {}

  async execute(
    modulo: ModuloSolicitante,
    entrada: EntradaSolicitudSeguimiento,
  ): Promise<DatosDiarioSeguimiento> {
    const marca = new Date();
    const { resumen, consulta, error } = validarSolicitudSeguimiento(entrada);
    const contexto: ContextoAuditoriaSeguimiento = {
      idModulo: modulo.id,
      idUsuario: resumen.id_usuario,
      periodoSolicitado: resumen.periodo,
      categoriasSolicitadas: resumen.categorias_solicitadas,
      marcaTemporalExposicion: marca,
    };

    if (modulo.codigo !== CODIGO_MODULO_SEGUIMIENTO || !modulo.id) {
      return this.denegar(contexto, 'MODULO_NO_AUTORIZADO');
    }
    if (!consulta) return this.denegar(contexto, error);

    const titular = await this.conFallo(contexto, () =>
      this.datos.verificarTitular(consulta.id_usuario),
    );
    if (titular === 'NO_ENCONTRADO') {
      return this.denegar(contexto, 'DIARIO_USUARIO_NO_ENCONTRADO');
    }
    if (titular === 'CONSENTIMIENTO_NO_VIGENTE') {
      return this.denegar(contexto, 'DIARIO_CONSENTIMIENTO_NO_VIGENTE');
    }

    const conMetricas = consulta.categorias.includes('METRICAS_ACTIVIDAD');
    const unidad = conMetricas
      ? await this.conFallo(contexto, () =>
          this.unidadReferencia(consulta, marca),
        )
      : null;
    if (unidad === 'INVALIDA') {
      return this.denegar(contexto, 'DIARIO_UNIDAD_TEMPORAL_INVALIDA');
    }

    const leidos = await this.conFallo(contexto, () =>
      this.datos.leer({
        idUsuario: consulta.id_usuario,
        periodo: { inicio: consulta.periodo_inicio, fin: consulta.periodo_fin },
        categorias: consulta.categorias,
        idEntrada: consulta.id_entrada,
        auditoria: contexto,
      }),
    );
    if (!leidos) {
      return this.denegar(contexto, 'DIARIO_CONSENTIMIENTO_NO_VIGENTE');
    }
    return this.armar(consulta, marca, leidos, unidad);
  }

  /** Unidad pedida (debe ser del usuario) o la vigente hoy en Colombia. */
  private async unidadReferencia(
    consulta: ConsultaSeguimientoDiario,
    marca: Date,
  ): Promise<UnidadEfectivaUsuario | null | 'INVALIDA'> {
    const { unidades } = await this.cronograma.unidadesEfectivasUsuario(
      consulta.id_usuario,
      marca,
    );
    if (consulta.unidad_temporal_referencia) {
      return (
        unidades.find(
          (u) => u.id_unidad_temporal === consulta.unidad_temporal_referencia,
        ) ?? 'INVALIDA'
      );
    }
    const hoy = fechaColombia.format(marca);
    return (
      unidades.find(
        (u) => u.fecha_inicio_efectiva <= hoy && hoy <= u.fecha_fin_efectiva,
      ) ?? null
    );
  }

  private armar(
    consulta: ConsultaSeguimientoDiario,
    marca: Date,
    leidos: DatosLeidosDiario,
    unidad: UnidadEfectivaUsuario | null,
  ): DatosDiarioSeguimiento {
    const respuesta: DatosDiarioSeguimiento = {
      id_usuario: consulta.id_usuario,
      periodo: leidos.periodo,
      marca_temporal_exposicion: marca.toISOString(),
      integridad: {
        modulo_origen: MODULO_ORIGEN_DATOS_DIARIO,
        version: VERSION_DATOS_DIARIO,
      },
      categorias_retornadas: consulta.categorias,
    };
    if (leidos.entradas) {
      respuesta.datos_estructurados = {
        datos_disponibles: leidos.entradas.length > 0,
        total_entradas_retornadas: leidos.entradas.length,
        entradas: leidos.entradas,
      };
    }
    if (leidos.metricas) {
      respuesta.metricas_actividad = this.metricas(leidos, unidad);
    }
    return respuesta;
  }

  private metricas(
    leidos: DatosLeidosDiario,
    unidad: UnidadEfectivaUsuario | null,
  ): MetricasActividadSeguimiento {
    const indice = leidos.indice ?? [];
    const metricas = leidos.metricas as MetricasLeidasDiario | 'NO_DISPONIBLES';
    if (metricas === 'NO_DISPONIBLES') {
      return {
        estado: 'NO_DISPONIBLES',
        datos_disponibles: false,
        mensaje: MENSAJE_METRICAS_NO_DISPONIBLES,
        metricas_vigentes: false,
        entradas_sin_reflejo_en_metricas: null,
        marca_temporal_calculo: null,
        calculo_completo: null,
        total_dias_activos: null,
        racha_activa: null,
        racha_maxima_historica: null,
        unidad_temporal_referencia: null,
        metricas_semanales: [],
        indice_actividad_binaria: indice,
      };
    }

    const calculadas = metricas.marca_temporal_calculo !== null;
    const { inicio_efectivo: inicio, fin_efectivo: fin } = leidos.periodo;
    return {
      estado: calculadas ? 'CALCULADAS' : 'SIN_CALCULO_PREVIO',
      datos_disponibles: calculadas,
      mensaje: calculadas ? null : MENSAJE_METRICAS_SIN_CALCULO,
      metricas_vigentes: metricas.metricas_vigentes,
      entradas_sin_reflejo_en_metricas:
        metricas.entradas_sin_reflejo_en_metricas,
      marca_temporal_calculo: metricas.marca_temporal_calculo,
      calculo_completo: metricas.calculo_completo,
      total_dias_activos: metricas.total_dias_activos,
      racha_activa: metricas.racha_activa,
      racha_maxima_historica: metricas.racha_maxima_historica,
      unidad_temporal_referencia: unidad ? this.unidad(unidad, metricas) : null,
      // Unidades que se cruzan con el periodo efectivo.
      metricas_semanales:
        inicio <= fin
          ? metricas.semanales.filter(
              (s) =>
                s.fecha_fin_efectiva >= inicio &&
                s.fecha_inicio_efectiva <= fin,
            )
          : [],
      indice_actividad_binaria: indice,
    };
  }

  private unidad(
    unidad: UnidadEfectivaUsuario,
    metricas: MetricasLeidasDiario,
  ): UnidadReferenciaSeguimiento {
    const fila = metricas.semanales.find(
      (s) => s.id_unidad_temporal === unidad.id_unidad_temporal,
    );
    return {
      id_unidad_temporal: unidad.id_unidad_temporal,
      fecha_inicio_efectiva: unidad.fecha_inicio_efectiva,
      fecha_fin_efectiva: unidad.fecha_fin_efectiva,
      calculada: fila !== undefined,
      dias_unidad: fila?.dias_unidad ?? null,
      frecuencia_uso_semanal: fila?.frecuencia_uso_semanal ?? 0,
      porcentaje_cumplimiento_minimo: fila?.porcentaje_cumplimiento_minimo ?? 0,
      porcentaje_cumplimiento_optimo: fila?.porcentaje_cumplimiento_optimo ?? 0,
      marca_temporal_calculo: fila?.marca_temporal_calculo ?? null,
    };
  }

  private async denegar(
    contexto: ContextoAuditoriaSeguimiento,
    codigo: CodigoDatosDiarioSeguimiento,
  ): Promise<never> {
    await this.datos.auditarRechazo(contexto, 'DENEGADA', codigo);
    throw new DatosDiarioSeguimientoException(codigo);
  }

  /** Cualquier fallo técnico se audita y se responde como no disponible. */
  private async conFallo<T>(
    contexto: ContextoAuditoriaSeguimiento,
    operacion: () => Promise<T>,
  ): Promise<T> {
    try {
      return await operacion();
    } catch (error) {
      await this.datos.auditarRechazo(
        contexto,
        'FALLIDA',
        'DIARIO_SEGUIMIENTO_NO_DISPONIBLE',
      );
      throw new DatosDiarioSeguimientoNoDisponibleException(error);
    }
  }
}
