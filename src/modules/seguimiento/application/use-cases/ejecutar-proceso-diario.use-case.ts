import { Injectable, Logger } from '@nestjs/common';
import { setTimeout as esperar } from 'node:timers/promises';
import { diaColombia } from '../../domain/consumo/frecuencia-consumo.calculador';
import {
  ProcesoProgramadoRepository,
  type EstudianteProgramado,
  type ResumenProceso,
} from '../ports/proceso-programado.repository';
import { VistaCohortePort } from '../ports/vista-cohorte.port';
import {
  configuracionProceso,
  type ConfiguracionProceso,
} from '../services/configuracion-proceso';
import { BarridoSesionesChatUseCase } from './barrido-sesiones-chat.use-case';
import { ConsolidarEntradasDiarioUseCase } from './consolidar-entradas-diario.use-case';
import { ProcesarRecalculoUseCase } from './procesar-recalculo.use-case';

const PAUSA_MS = 500;

/** RF-75: proceso diario de barrido, recálculo, cierre de unidad y cohorte. */
@Injectable()
export class EjecutarProcesoDiarioUseCase {
  private readonly logger = new Logger(EjecutarProcesoDiarioUseCase.name);

  constructor(
    private readonly repositorio: ProcesoProgramadoRepository,
    private readonly barrido: BarridoSesionesChatUseCase,
    private readonly diario: ConsolidarEntradasDiarioUseCase,
    private readonly motor: ProcesarRecalculoUseCase,
    private readonly vista: VistaCohortePort,
  ) {}

  async execute(ahora = new Date()): Promise<void> {
    const configuracion = configuracionProceso();
    const fecha = diaColombia(ahora);
    await this.repositorio.liberarColgadas(configuracion.colgadoMs);
    const idEjecucion = await this.repositorio.iniciar(fecha);
    if (idEjecucion === null) return;

    const inicio = Date.now();
    const resumen: ResumenProceso = {
      fechaEjecucion: fecha,
      usuariosProcesados: 0,
      usuariosOmitidos: 0,
      usuariosFallidos: 0,
      sesionesAbandonadas: 0,
      eventosReintentados: 0,
      unidadesCerradas: 0,
      pasosFallidos: [],
      duracionMs: 0,
    };
    let estado: 'COMPLETADA' | 'FALLIDA' = 'COMPLETADA';
    try {
      await this.paso(resumen, 'BARRIDO_CHAT', async () => {
        const chat = await this.barrido.execute(ahora);
        resumen.sesionesAbandonadas = chat.abandonadas;
        resumen.eventosReintentados += chat.reintentadas;
      });
      await this.paso(resumen, 'REINTENTO_DIARIO', async () => {
        const entradas = await this.diario.execute(ahora);
        resumen.eventosReintentados += entradas.filter(
          (entrada) => entrada.resultado === 'EXITOSA',
        ).length;
      });
      await this.recorrer(idEjecucion, fecha, configuracion, resumen);
    } catch (cause) {
      estado = 'FALLIDA';
      this.logger.error(
        'RF-75: el proceso diario no pudo completarse.',
        nombreError(cause),
      );
    }
    await this.paso(resumen, 'VISTA_COHORTE', async () => {
      await this.vista.actualizarProgramada();
    });
    await this.paso(resumen, 'CONTEO_CIERRES', async () => {
      resumen.unidadesCerradas =
        await this.repositorio.contarCierres(idEjecucion);
    });
    resumen.duracionMs = Date.now() - inicio;
    await this.repositorio.finalizar(idEjecucion, estado, resumen);
  }

  private async recorrer(
    idEjecucion: string,
    fecha: string,
    configuracion: ConfiguracionProceso,
    resumen: ResumenProceso,
  ): Promise<void> {
    const { lote } = configuracion;
    let cursor: string | null = null;
    let estudiantes: EstudianteProgramado[];
    do {
      estudiantes = await this.repositorio.listarEstudiantes(
        fecha,
        cursor,
        lote,
      );
      const errores = new Map<string, string>();
      const encolados: string[] = [];
      for (const { idUsuario, yaProcesado } of estudiantes) {
        if (yaProcesado) continue;
        try {
          const conCierre =
            await this.repositorio.tieneCierresPendientes(idUsuario);
          await this.repositorio.encolar(idUsuario, conCierre);
          encolados.push(idUsuario);
        } catch (cause) {
          errores.set(idUsuario, nombreError(cause));
        }
      }
      // El resultado de cada estudiante se conoce al terminar sus cálculos.
      await this.calcular(encolados, configuracion, resumen, errores);
      for (const estudiante of estudiantes)
        await this.registrar(
          idEjecucion,
          fecha,
          estudiante,
          errores.get(estudiante.idUsuario) ?? null,
          resumen,
        );
      cursor = estudiantes.at(-1)?.idUsuario ?? null;
    } while (estudiantes.length === lote);
  }

  /** Calcula el lote y espera los trabajos que atienda otro consumidor. */
  private async calcular(
    idsUsuario: string[],
    { lote, esperaMs }: ConfiguracionProceso,
    resumen: ResumenProceso,
    errores: Map<string, string>,
  ): Promise<void> {
    if (idsUsuario.length === 0) return;
    const limite = Date.now() + esperaMs;
    try {
      for (;;) {
        // Límite para no quedarse atendiendo los eventos que sigan llegando.
        for (let i = 0; i < lote * 2; i++)
          if (!(await this.motor.procesarSiguiente())) break;
        const { pendientes, fallidos } =
          await this.repositorio.estadoRecalculo(idsUsuario);
        if (pendientes.length === 0 || Date.now() >= limite) {
          for (const id of pendientes) errores.set(id, 'RECALCULO_PENDIENTE');
          for (const id of fallidos) errores.set(id, 'RECALCULO_FALLIDO');
          return;
        }
        await esperar(Math.min(PAUSA_MS, esperaMs));
      }
    } catch (cause) {
      for (const id of idsUsuario) errores.set(id, 'RECALCULO_SIN_CONFIRMAR');
      if (!resumen.pasosFallidos.includes('RECALCULO'))
        resumen.pasosFallidos.push('RECALCULO');
      this.logger.error('RF-75: falló RECALCULO.', nombreError(cause));
    }
  }

  private async registrar(
    idEjecucion: string,
    fecha: string,
    { idUsuario, yaProcesado }: EstudianteProgramado,
    error: string | null,
    resumen: ResumenProceso,
  ): Promise<void> {
    let fallo = error;
    try {
      await this.repositorio.registrarUsuario(
        idEjecucion,
        idUsuario,
        fecha,
        fallo,
      );
    } catch (cause) {
      fallo = nombreError(cause);
    }
    if (fallo !== null) resumen.usuariosFallidos++;
    else if (yaProcesado) resumen.usuariosOmitidos++;
    else resumen.usuariosProcesados++;
  }

  /** Un paso general fallido se anota y no detiene los siguientes. */
  private async paso(
    resumen: ResumenProceso,
    nombre: string,
    accion: () => Promise<void>,
  ): Promise<void> {
    try {
      await accion();
    } catch (cause) {
      if (!resumen.pasosFallidos.includes(nombre))
        resumen.pasosFallidos.push(nombre);
      this.logger.error(`RF-75: falló ${nombre}.`, nombreError(cause));
    }
  }
}

const nombreError = (cause: unknown): string =>
  cause instanceof Error ? cause.name : 'ERROR_DESCONOCIDO';
