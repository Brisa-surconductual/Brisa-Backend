import { Injectable, Logger } from '@nestjs/common';
import {
  AdherenciaGlobalCalculador,
  AdherenciaSesionesCalculador,
  PESOS_ADHERENCIA_POR_DEFECTO,
  UsoDiarioCalculador,
  VERSION_ADHERENCIA,
  VERSION_DIARIO,
  VERSION_SESIONES,
  type ComponentesAdherencia,
} from '../../domain/adherencia/adherencia.calculadores';
import {
  diaColombia,
  moverDia,
} from '../../domain/consumo/frecuencia-consumo.calculador';
import type {
  CalculadorIndicadores,
  Indicador,
  ResultadoCalculo,
  ResultadoIndicador,
} from '../ports/calculador-indicadores';
import {
  AdherenciaRepository,
  type AdherenciaUnidad,
  type CalculoAdherencia,
  type SesionConsolidadaAdherencia,
} from '../ports/adherencia.repository';
import {
  FuenteDiarioPort,
  ProgresionNarrativaPort,
  SesionesProgramadasPort,
  TasaAperturaPort,
} from '../ports/fuentes-adherencia.port';
import { ParametrosVigentesPort } from '../ports/parametros-vigentes.port';

@Injectable()
export class CalcularAdherenciaUseCase implements CalculadorIndicadores {
  private readonly logger = new Logger(CalcularAdherenciaUseCase.name);

  constructor(
    private readonly repositorio: AdherenciaRepository,
    private readonly programacion: SesionesProgramadasPort,
    private readonly diario: FuenteDiarioPort,
    private readonly narrativa: ProgresionNarrativaPort,
    private readonly notificaciones: TasaAperturaPort,
    private readonly parametros: ParametrosVigentesPort,
  ) {}

  readonly indicadores = [
    'ADHERENCIA_SESIONES',
    'USO_DIARIO',
    'ADHERENCIA_GLOBAL',
  ] as const;

  async calcular(
    idUsuario: string,
    solicitados: Indicador[],
    ahora: Date,
  ): Promise<ResultadoCalculo> {
    const sesiones = await this.repositorio.obtenerSesiones(idUsuario, ahora);
    const calculo = await this.derivar(idUsuario, sesiones, ahora);
    const unidades = await this.repositorio.guardar(idUsuario, ahora, calculo);
    const detalle: Partial<Record<Indicador, ResultadoIndicador>> = {
      ADHERENCIA_SESIONES: {
        indicador: 'ADHERENCIA_SESIONES',
        estado: calculo.chatPendiente ? 'DESACTUALIZADO' : 'ACTUALIZADO',
        version: VERSION_SESIONES,
        evidencia: { pendiente: calculo.chatPendiente },
      },
      USO_DIARIO: {
        indicador: 'USO_DIARIO',
        estado: calculo.diarioDesactualizado ? 'DESACTUALIZADO' : 'ACTUALIZADO',
        version: VERSION_DIARIO,
      },
      ADHERENCIA_GLOBAL: {
        indicador: 'ADHERENCIA_GLOBAL',
        estado:
          calculo.chatPendiente || calculo.reintentar
            ? 'DESACTUALIZADO'
            : 'ACTUALIZADO',
        version: VERSION_ADHERENCIA,
        evidencia: { unidades },
      },
    };
    return {
      indicadores: solicitados.flatMap((i) => detalle[i] ?? []),
      proximoCierre: calculo.proximoCierre,
      reintentar: calculo.reintentar,
    };
  }

  private async derivar(
    idUsuario: string,
    sesiones: SesionConsolidadaAdherencia[],
    ahora: Date,
  ): Promise<CalculoAdherencia> {
    const [programacion, parametros] = await Promise.all([
      this.programacion.obtener(idUsuario, ahora),
      this.parametros.obtenerSnapshot(),
    ]);
    const { unidades, cierresChat } = programacion;
    const hoy = diaColombia(ahora);
    const iniciadas = unidades.filter((unidad) => unidad.inicio <= hoy);
    const proxima = unidades.find((unidad) => unidad.fin >= hoy);
    const proximoCierre =
      proxima === undefined
        ? null
        : new Date(`${moverDia(proxima.fin, 1)}T00:00:00-05:00`);

    const pesos = parametros.PESOS_ADHERENCIA ?? PESOS_ADHERENCIA_POR_DEFECTO;
    const referenciaDiario =
      parametros.REFERENCIA_CUMPLIMIENTO_DIARIO ?? 'OPTIMO';
    if (!parametros.PESOS_ADHERENCIA)
      this.logger.warn('RF-67: se aplicaron los pesos por defecto.');

    const fuente =
      iniciadas.length > 0
        ? await this.diario.metricasActividad(
            idUsuario,
            iniciadas[0].inicio,
            hoy,
          )
        : { estado: 'DISPONIBLE' as const, metricas: [] };
    const metricas = new Map(
      fuente.estado === 'DISPONIBLE'
        ? fuente.metricas.map((m) => [m.id_unidad_temporal, m])
        : [],
    );
    const diarioDesactualizado = fuente.estado !== 'DISPONIBLE';
    const sesionesConsolidadas = new Set<string>();
    const completadasPorUnidad = new Map<string, number>();
    for (const { id_sesion, id_unidad_temporal } of sesiones) {
      if (sesionesConsolidadas.has(id_sesion)) continue;
      sesionesConsolidadas.add(id_sesion);
      if (id_unidad_temporal) {
        completadasPorUnidad.set(
          id_unidad_temporal,
          (completadasPorUnidad.get(id_unidad_temporal) ?? 0) + 1,
        );
      }
    }
    const pendientes = new Set<string>();
    const idsIniciadas = new Set(iniciadas.map((u) => u.id_unidad_temporal));
    for (const cierre of cierresChat) {
      if (sesionesConsolidadas.has(cierre.id)) continue;
      const inicio = diaColombia(cierre.inicio);
      const unidad =
        cierre.unidad ??
        iniciadas.find((u) => u.inicio <= inicio && inicio <= u.fin)
          ?.id_unidad_temporal;
      if (unidad && idsIniciadas.has(unidad)) pendientes.add(unidad);
    }

    const resultados: AdherenciaUnidad[] = [];
    let programadas = 0;
    let completadas = 0;
    let chatPendiente = false;
    for (const unidad of iniciadas) {
      const idUnidad = unidad.id_unidad_temporal;
      chatPendiente ||= pendientes.has(idUnidad);
      const completadasUnidad = completadasPorUnidad.get(idUnidad) ?? 0;
      // Cada unidad captura el acumulado hasta ese corte del cronograma.
      if ((unidad.publicada && unidad.fin < hoy) || completadasUnidad > 0)
        programadas++;
      completadas += completadasUnidad;
      const chat = chatPendiente
        ? null
        : AdherenciaSesionesCalculador(programadas, completadas);
      const uso = diarioDesactualizado
        ? null
        : UsoDiarioCalculador(metricas.get(idUnidad), referenciaDiario);
      const [gamificacion, notificaciones] = await Promise.all([
        this.narrativa.obtener(idUsuario, idUnidad),
        this.notificaciones.obtener(idUsuario, idUnidad),
      ]);
      const componentes: ComponentesAdherencia = {
        chat: chat?.componente ?? {
          valor: null,
          causa: 'FUENTE_NO_DISPONIBLE',
        },
        diario: uso?.componente ?? {
          valor: null,
          causa: 'FUENTE_NO_DISPONIBLE',
        },
        gamificacion,
        notificaciones,
      };
      const global = AdherenciaGlobalCalculador(componentes, pesos);
      resultados.push({
        idUnidad,
        sesiones: chat,
        diario: uso,
        componentes,
        global,
        tipoValor:
          unidad.fin < hoy &&
          !chatPendiente &&
          fuente.estado !== 'DESACTUALIZADO'
            ? 'DEFINITIVO'
            : 'PROVISIONAL',
      });
    }

    if (resultados.some((unidad) => unidad.global.pesosNormalizados))
      this.logger.warn('RF-67: se normalizaron los pesos para el cálculo.');
    return {
      unidades: resultados,
      pesos,
      referenciaDiario,
      chatPendiente: pendientes.size > 0,
      diarioDesactualizado,
      // La consolidación de Chat vuelve a encolar al persistir el cierre.
      reintentar: fuente.estado === 'DESACTUALIZADO',
      proximoCierre,
    };
  }
}
