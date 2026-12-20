import { Injectable } from '@nestjs/common';
import {
  diaColombia,
  diasTranscurridos,
  moverDia,
} from '../../domain/consumo/frecuencia-consumo.calculador';
import { unidadTerminada } from '../../domain/policies/unidad-terminada.policy';
import { UnidadConsumoNoEncontradaException } from '../../domain/exceptions/unidad-consumo-no-encontrada.exception';
import { ConsumoRepository } from '../ports/consumo.repository';
import { UnidadesConsumoService } from '../services/unidades-consumo.service';

@Injectable()
export class ConsultarFrecuenciaConsumoUseCase {
  constructor(
    private readonly unidades: UnidadesConsumoService,
    private readonly repositorio: ConsumoRepository,
  ) {}

  async execute(idUsuario: string, idUnidad?: string, ahora = new Date()) {
    const hoy = diaColombia(ahora);
    const unidades = await this.unidades.listar(idUsuario, ahora);
    const unidad =
      idUnidad === undefined
        ? unidades.filter((u) => u.inicio_instante <= ahora).at(-1)
        : unidades.find((u) => u.id_unidad_temporal === idUnidad.toLowerCase());
    if (idUnidad !== undefined && unidad === undefined)
      throw new UnidadConsumoNoEncontradaException();

    const hasta =
      unidad !== undefined && unidadTerminada(unidad, ahora) ? unidad.fin : hoy;
    const desde = moverDia(hasta, -13);
    const data = await this.repositorio.leer(
      idUsuario,
      unidad?.id_unidad_temporal ?? null,
      desde,
      hasta,
    );
    const diaria = new Map(data.diarias.map((dia) => [dia.fecha, dia]));
    const frecuenciasDiarias = Array.from({ length: 14 }, (_, i) => {
      const fecha = moverDia(desde, i);
      return (
        diaria.get(fecha) ?? {
          fecha,
          valor: null,
          tipo_reporte: 'NO_REPORTADO',
          id_sesion: null,
        }
      );
    });
    const porUnidad = new Map(
      data.frecuencias.map((f) => [f.id_unidad_temporal, f]),
    );
    const actual =
      unidad === undefined
        ? undefined
        : porUnidad.get(unidad.id_unidad_temporal);
    const { tipo_valor, ...tendencia } = data.tendencia ?? {
      tipo_valor: 'PROVISIONAL',
      valor: 'NO_CALCULADA',
      variacion_porcentual: null,
      origen_referencia:
        unidad === undefined
          ? null
          : unidad === unidades[0]
            ? 'LINEA_BASE'
            : 'UNIDAD_ANTERIOR',
      causa: 'DATOS_INSUFICIENTES',
    };

    return {
      frecuencias_diarias: frecuenciasDiarias,
      frecuencia_unidad:
        unidad === undefined
          ? null
          : {
              id_unidad_temporal: unidad.id_unidad_temporal,
              nombre_unidad: unidad.nombre_unidad,
              promedio: actual?.promedio ?? null,
              dias_reportados: actual?.dias_reportados ?? 0,
              dias_sin_reporte:
                actual?.dias_sin_reporte ?? diasTranscurridos(unidad, hoy),
              estado: actual?.estado ?? 'NO_CALCULADA',
            },
      historial_unidades: unidades.flatMap((u) => {
        const f = porUnidad.get(u.id_unidad_temporal);
        return f?.estado === 'CALCULADA' &&
          u.id_unidad_temporal !== unidad?.id_unidad_temporal
          ? [
              {
                id_unidad_temporal: u.id_unidad_temporal,
                orden_unidad: u.orden_unidad,
                promedio: f.promedio,
                estado: f.estado,
              },
            ]
          : [];
      }),
      total_dias_reportados: data.total_dias_reportados,
      tendencia,
      advertencias: data.excluidos > 0 ? ['REGISTROS_EXCLUIDOS_POR_RANGO'] : [],
      estado_indicador: data.estado_indicador,
      tipo_valor,
      fecha_ultimo_calculo: data.fecha_ultimo_calculo?.toISOString() ?? null,
    };
  }
}
