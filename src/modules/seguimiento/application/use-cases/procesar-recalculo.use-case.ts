import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CALCULADORES_INDICADORES,
  type CalculadorIndicadores,
  type Indicador,
  type ResultadoCalculo,
  type ResultadoIndicador,
} from '../ports/calculador-indicadores';
import { CierresUnidadPort } from '../ports/cierres-unidad.port';
import {
  ColaRecalculoRepository,
  type EstadoEjecucion,
  type TrabajoRecalculo,
} from '../ports/cola-recalculo.repository';
import { configuracionRecalculo } from '../services/configuracion-recalculo';

const META_TOTAL_MS = 10_000;
const INDICADORES_DE_CIERRE: Indicador[] = [
  'TENDENCIA_CONSUMO',
  'ADHERENCIA_GLOBAL',
];

class TiempoExcedido extends Error {}

/** RF-56 / RF-80 / RF-82: único consumidor de la cola de recálculo. */
@Injectable()
export class ProcesarRecalculoUseCase {
  private readonly logger = new Logger(ProcesarRecalculoUseCase.name);
  private readonly configuracion = configuracionRecalculo();

  constructor(
    private readonly cola: ColaRecalculoRepository,
    @Inject(CALCULADORES_INDICADORES)
    private readonly calculadores: CalculadorIndicadores[],
    private readonly cierres: CierresUnidadPort,
  ) {}

  async procesarSiguiente(): Promise<boolean> {
    const trabajo = await this.cola.reclamar();
    if (!trabajo) return false;
    try {
      await this.ejecutar(trabajo);
    } catch (cause) {
      this.logger.error(
        'No se pudo completar el recálculo de seguimiento.',
        cause instanceof Error ? cause.name : undefined,
      );
      // El usuario pudo suprimirse junto con su trabajo.
      await this.abandonar(trabajo).catch(() => undefined);
    }
    const total = Date.now() - trabajo.fechaCreacion.getTime();
    if (trabajo.intentos === 1 && total > META_TOTAL_MS)
      this.logger.warn(`RF-56: el recálculo tardó ${total} ms.`);
    return true;
  }

  private async abandonar(trabajo: TrabajoRecalculo): Promise<void> {
    const plazo = this.plazoReintento(trabajo);
    await this.cola.finalizar(
      trabajo.idTrabajo,
      'FALLIDO',
      'FALLO_MOTOR',
      plazo,
    );
    if (plazo !== null) return;
    await this.cola.marcarAbandonados(trabajo.idUsuario, 'FALLO_MOTOR');
    await this.registrar(
      trabajo,
      Date.now(),
      'FALLIDO',
      [],
      'FALLO_MOTOR',
      true,
    );
  }

  private async ejecutar(trabajo: TrabajoRecalculo): Promise<void> {
    const inicio = Date.now();
    const { idUsuario, fuentes } = trabajo;
    let solicitados: Indicador[];
    try {
      solicitados = await this.cola.indicadoresPara(fuentes);
      if (solicitados.length === 0) throw new Error('Sin dependencias');
    } catch {
      this.logger.error('RF-56: la tabla de dependencias no está disponible.');
      await this.cerrar(
        trabajo,
        inicio,
        'FALLIDO',
        [],
        'TABLA_DEPENDENCIAS_NO_DISPONIBLE',
        true,
      );
      return;
    }

    const grupos = new Map<CalculadorIndicadores, Indicador[]>();
    for (const indicador of solicitados) {
      const calculador = this.calculadores.find((c) =>
        c.indicadores.includes(indicador),
      );
      if (!calculador) continue;
      grupos.set(calculador, [...(grupos.get(calculador) ?? []), indicador]);
    }
    await this.cola.marcar(
      idUsuario,
      [...grupos.values()].flat(),
      'CALCULANDO',
    );

    // Un solo instante: lo que un cálculo da por terminado también lo está
    // para los demás y para el cierre.
    const ahora = new Date();
    const resultados: ResultadoIndicador[] = [];
    const cierres: (Date | null)[] = [];
    let reintentar = false;
    for (const [calculador, indicadores] of grupos) {
      let calculo: ResultadoCalculo;
      try {
        calculo = await this.conLimite(
          calculador.calcular(idUsuario, indicadores, ahora),
        );
        if (calculo.proximoCierre !== undefined)
          cierres.push(calculo.proximoCierre);
      } catch (cause) {
        const error =
          cause instanceof TiempoExcedido ? 'TIEMPO_EXCEDIDO' : 'FALLO_CALCULO';
        this.logger.warn(
          `RF-56: ${error} en ${indicadores.join(', ')} (${cause instanceof Error ? cause.name : 'error'}).`,
        );
        calculo = {
          indicadores: indicadores.map((indicador) => ({
            indicador,
            estado: 'ERROR_CALCULO',
            error,
          })),
        };
      }
      reintentar ||= calculo.reintentar === true;
      for (const indicador of indicadores) {
        const resultado: ResultadoIndicador = calculo.indicadores.find(
          (r) => r.indicador === indicador,
        ) ?? { indicador, estado: 'DESACTUALIZADO' };
        resultados.push(resultado);
        await this.cola.marcar(
          idUsuario,
          [indicador],
          resultado.estado,
          resultado.error,
        );
      }
    }

    // RF-75: el cierre solo depende de RF-58 y RF-67, ya persistidos.
    const calculoFallido = resultados.some(
      (r) =>
        r.estado === 'ERROR_CALCULO' &&
        INDICADORES_DE_CIERRE.includes(r.indicador),
    );
    if (
      !calculoFallido &&
      (fuentes.includes('CIERRE_UNIDAD') ||
        fuentes.includes('RECALCULO_PROGRAMADO'))
    )
      resultados.push(...(await this.cerrarUnidades(idUsuario, ahora)));

    const fallidos = resultados.filter((r) => r.estado === 'ERROR_CALCULO');
    // Un cierre que no se calculó entero conserva su agenda para repetirse.
    const cierreIncompleto =
      fallidos.length > 0 && fuentes.includes('CIERRE_UNIDAD');
    if (cierres.length > 0 && !cierreIncompleto)
      await this.agendar(idUsuario, cierres);

    const estado: EstadoEjecucion =
      fallidos.length === 0
        ? 'EXITOSO'
        : fallidos.length === resultados.length
          ? 'FALLIDO'
          : 'PARCIAL';
    await this.cerrar(
      trabajo,
      inicio,
      estado,
      resultados.map(({ evidencia, ...resultado }) => ({
        ...resultado,
        ...evidencia,
        fuentes,
      })),
      fallidos[0]?.error ?? (fallidos.length ? 'FALLO_CALCULO' : null),
      reintentar || fallidos.length > 0,
    );
  }

  /** RF-69 a RF-75: deja el estado y la evidencia de cada indicador del cierre. */
  private async cerrarUnidades(
    idUsuario: string,
    ahora: Date,
  ): Promise<ResultadoIndicador[]> {
    const { resultados } = await this.cierres.registrarDefinitivos(
      idUsuario,
      ahora,
    );
    const ultimo = new Map(resultados.map((r) => [r.indicador, r]));
    for (const { indicador, estado, error } of ultimo.values())
      await this.cola.marcar(idUsuario, [indicador], estado, error);
    return resultados;
  }

  private async agendar(
    idUsuario: string,
    cierres: (Date | null)[],
  ): Promise<void> {
    const proximo = cierres
      .filter((fecha) => fecha !== null)
      .sort((a, b) => a.getTime() - b.getTime())[0];
    await this.cola.agendarCierre(idUsuario, proximo ?? null);
  }

  /** La bitácora se escribe después de persistir los resultados (RF-82). */
  private async cerrar(
    trabajo: TrabajoRecalculo,
    inicio: number,
    estado: EstadoEjecucion,
    indicadores: Record<string, unknown>[],
    error: string | null,
    reintentar: boolean,
  ): Promise<void> {
    await this.registrar(
      trabajo,
      inicio,
      estado,
      indicadores,
      error,
      estado !== 'EXITOSO',
    );
    const plazo = reintentar ? this.plazoReintento(trabajo) : null;
    await this.cola.finalizar(
      trabajo.idTrabajo,
      // La base cierra sin reintento todo lo que llega como EXITOSO.
      plazo !== null && estado === 'EXITOSO' ? 'PARCIAL' : estado,
      error,
      plazo,
    );
  }

  private registrar(
    trabajo: TrabajoRecalculo,
    inicio: number,
    estado: EstadoEjecucion,
    indicadores: Record<string, unknown>[],
    error: string | null,
    revisionTecnica: boolean,
  ): Promise<void> {
    return this.cola.registrar({
      idUsuario: trabajo.idUsuario,
      fuente: trabajo.fuentes[0],
      idEventoOrigen:
        trabajo.idsRegistroOrigen.length === 1
          ? trabajo.idsRegistroOrigen[0]
          : null,
      indicadores,
      estado,
      duracionMs: Date.now() - inicio,
      error,
      revisionTecnica,
    });
  }

  private plazoReintento({ intentos }: TrabajoRecalculo): number | null {
    return intentos > this.configuracion.maxIntentos
      ? null
      : 1_000 * Math.min(300, 2 ** intentos);
  }

  private conLimite<T>(promesa: Promise<T>): Promise<T> {
    let reloj: NodeJS.Timeout | undefined;
    const limite = new Promise<never>((_, rechazar) => {
      reloj = setTimeout(
        () => rechazar(new TiempoExcedido()),
        this.configuracion.timeoutMs,
      );
    });
    return Promise.race([promesa, limite]).finally(() => clearTimeout(reloj));
  }
}
