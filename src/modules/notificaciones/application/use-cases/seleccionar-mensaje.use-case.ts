import { Injectable, Logger } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { isUUID } from 'class-validator';
import {
  TIPOS_MENSAJE,
  type TipoMensaje,
  type MomentoEntrega,
} from '../../domain/mensajes.types';
import {
  SEGMENTOS_FRANJA,
  type SegmentoFranja,
} from '../../domain/parametros.types';
import { CAUSA_SIN_MENSAJE_DISPONIBLE } from '../../domain/enums/causa-notificacion.enum';
import {
  BancoMensajesNoDisponibleException,
  SeleccionMensajeInvalidaException,
} from '../../domain/exceptions/seleccion-mensaje.exception';
import { SeleccionMensajesRepository } from '../../domain/repositories/seleccion-mensajes.repository';

export interface SolicitudSeleccionMensaje {
  id_usuario: string;
  tipo_mensaje: TipoMensaje;
  momento: SegmentoFranja;
  fin_de_semana: boolean;
}

export type ResultadoSeleccionMensaje =
  | {
      id_mensaje: string;
      texto: string;
      tipo_mensaje: TipoMensaje;
      momento: MomentoEntrega;
      restriccion_no_repeticion_aplicada: boolean;
      seleccion_con_restriccion_levantada: boolean;
    }
  | { id_mensaje: null; causa: typeof CAUSA_SIN_MENSAJE_DISPONIBLE };

const DIA_MS = 24 * 60 * 60 * 1000;
const DESFASE_COLOMBIA_MS = 5 * 60 * 60 * 1000;

/** Intervalo [inicio de ayer, inicio de hoy) en UTC-5, expresado en UTC. */
function intervaloDiaAnterior(ahora: Date): { desde: Date; hasta: Date } {
  const hoyColombia = Math.floor(
    (ahora.getTime() - DESFASE_COLOMBIA_MS) / DIA_MS,
  );
  const inicioHoy = hoyColombia * DIA_MS + DESFASE_COLOMBIA_MS;
  return { desde: new Date(inicioHoy - DIA_MS), hasta: new Date(inicioHoy) };
}

/** RF-90: operación interna de solo lectura; el solicitante gestiona el envío e historial. */
@Injectable()
export class SeleccionarMensajeUseCase {
  private readonly logger = new Logger(SeleccionarMensajeUseCase.name);

  constructor(private readonly repositorio: SeleccionMensajesRepository) {}

  async execute(
    entrada: SolicitudSeleccionMensaje,
  ): Promise<ResultadoSeleccionMensaje> {
    if (
      !isUUID(entrada?.id_usuario) ||
      !TIPOS_MENSAJE.includes(entrada.tipo_mensaje) ||
      !SEGMENTOS_FRANJA.includes(entrada.momento) ||
      typeof entrada.fin_de_semana !== 'boolean'
    ) {
      throw new SeleccionMensajeInvalidaException();
    }

    const { tipo_mensaje, momento, fin_de_semana, id_usuario } = entrada;
    const { desde, hasta } = intervaloDiaAnterior(new Date());
    const contexto = { tipo_mensaje, momento, fin_de_semana };
    const candidatos = await this.repositorio
      .candidatos(tipo_mensaje, momento, fin_de_semana)
      .catch((error: unknown) => {
        throw new BancoMensajesNoDisponibleException(error);
      });

    if (candidatos.length === 0) {
      this.logger.warn({ codigo: CAUSA_SIN_MENSAJE_DISPONIBLE, ...contexto });
      return { id_mensaje: null, causa: CAUSA_SIN_MENSAJE_DISPONIBLE };
    }

    const historial = await this.repositorio
      .entregadosEntre(id_usuario, desde, hasta)
      .catch(() => {
        this.logger.warn({ codigo: 'HISTORIAL_NO_DISPONIBLE', ...contexto });
        return null;
      });
    const entregados = new Set(historial ?? []);
    // Pesos binarios: ayer tiene peso 0; los demás, peso 1.
    const noRepetidos = candidatos.filter(
      ({ idMensaje }) => !entregados.has(idMensaje),
    );
    // RF-90 mantiene los demás filtros aunque deba levantar esta restricción.
    const restriccionLevantada = noRepetidos.length === 0;
    if (restriccionLevantada) {
      this.logger.warn({
        codigo: 'RESTRICCION_NO_REPETICION_LEVANTADA',
        ...contexto,
      });
    }
    const elegibles = restriccionLevantada ? candidatos : noRepetidos;

    // randomInt distribuye uniformemente los candidatos que conservan peso 1.
    const elegido = elegibles[randomInt(elegibles.length)];
    return {
      id_mensaje: elegido.idMensaje,
      texto: elegido.texto,
      tipo_mensaje,
      momento: elegido.momento,
      restriccion_no_repeticion_aplicada:
        historial !== null && !restriccionLevantada,
      seleccion_con_restriccion_levantada: restriccionLevantada,
    };
  }
}
