import { Injectable } from '@nestjs/common';
import { diaColombia } from '../../../domain/consumo/frecuencia-consumo.calculador';
import { ProgresoRepository } from '../../ports/progreso.repository';
import { RachaRepository } from '../../ports/racha.repository';
import {
  ResumenSeguimientoRepository,
  type EstadoDeIndicador,
  type EstadoIndicadorResumen,
  type IndicadorDelResumen,
} from '../../ports/resumen-seguimiento.repository';
import { UnidadesConsumoService } from '../../services/unidades-consumo.service';

interface ConEstado {
  estado_indicador: EstadoIndicadorResumen;
  fecha_ultimo_calculo: string | null;
}

/** Sin registro de estado, el indicador se informa desactualizado (RF-56). */
function estadoDe(estado: EstadoDeIndicador | undefined): ConEstado {
  return {
    estado_indicador: estado?.estado ?? 'DESACTUALIZADO',
    fecha_ultimo_calculo: estado?.fecha_ultimo_calculo?.toISOString() ?? null,
  };
}

/**
 * RF-73 y RF-81: resumen «Mi progreso». Solo lee lo persistido, nunca
 * recalcula, y todas las lecturas se acotan al usuario de la sesión.
 */
@Injectable()
export class ConsultarResumenSeguimientoUseCase {
  constructor(
    private readonly rachas: RachaRepository,
    private readonly resumen: ResumenSeguimientoRepository,
    private readonly progreso: ProgresoRepository,
    private readonly unidades: UnidadesConsumoService,
  ) {}

  async execute(idUsuario: string, ahora: Date = new Date()) {
    const [racha, lectura, cierre, unidades] = await Promise.all([
      this.rachas.leer(idUsuario),
      this.resumen.leer(idUsuario),
      this.progreso.ultimoCierre(idUsuario),
      this.unidades.listar(idUsuario, ahora),
    ]);
    const hoy = diaColombia(ahora);
    const actual = unidades.find((u) => u.inicio <= hoy && hoy <= u.fin);
    const de = (indicador: IndicadorDelResumen) =>
      estadoDe(lectura.estados[indicador]);

    const { tendencia, adherencia } = lectura;
    const indice = adherencia?.indice ?? null;
    const mensaje = cierre?.retroalimentacion ?? null;

    return {
      unidad_actual: actual
        ? {
            id_unidad_temporal: actual.id_unidad_temporal,
            nombre_unidad: actual.nombre_unidad,
            orden_unidad: actual.orden_unidad,
          }
        : null,
      racha: {
        disponible: racha.fecha_ultimo_calculo !== null,
        valor: racha.racha_activa,
        maximo_historico: racha.maximo_historico_racha,
        estado_racha: racha.estado_racha,
        estado_indicador: racha.estado_indicador,
        fecha_ultimo_calculo: racha.fecha_ultimo_calculo?.toISOString() ?? null,
      },
      tendencia_consumo: {
        disponible: tendencia !== null && tendencia.valor !== 'NO_CALCULADA',
        valor: tendencia?.valor ?? 'NO_CALCULADA',
        tipo_valor: tendencia?.tipo_valor ?? null,
        ...de('TENDENCIA_CONSUMO'),
      },
      adherencia: {
        disponible: indice !== null,
        valor: indice,
        tipo_valor: adherencia?.tipo_valor ?? null,
        ...de('ADHERENCIA_GLOBAL'),
      },
      estado_emocional_predominante: {
        disponible: lectura.emocional.length > 0,
        valor: lectura.emocional,
        ...de('DISTRIBUCION_EMOCIONAL'),
      },
      ultimo_progreso: {
        // Una unidad cerrada sin participación también es un cierre disponible.
        disponible: cierre !== null,
        id_unidad_temporal: cierre?.id_unidad_temporal ?? null,
        puntaje: cierre?.puntaje ?? null,
        // Una unidad sin participación no se presenta como INICIAL (RF-70).
        nivel: cierre?.sin_participacion ? null : (cierre?.nivel ?? null),
        sin_participacion: cierre?.sin_participacion ?? false,
        ...de('NIVEL_PROGRESO'),
      },
      retroalimentacion: {
        disponible: mensaje !== null,
        id_unidad_temporal: mensaje ? cierre?.id_unidad_temporal : null,
        mensaje: mensaje?.mensaje ?? null,
        version_plantilla: mensaje?.version_plantilla ?? null,
        provisional: mensaje?.provisional ?? null,
        ...de('RETROALIMENTACION'),
      },
      fecha_generacion: ahora.toISOString(),
    };
  }
}
