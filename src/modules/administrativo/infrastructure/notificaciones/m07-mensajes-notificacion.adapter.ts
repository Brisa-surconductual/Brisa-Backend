import { Injectable } from '@nestjs/common';
import { GestionarBancoMensajesUseCase } from '../../../notificaciones/application/use-cases/gestionar-banco-mensajes.use-case';
import { BancoMensajesError } from '../../../notificaciones/domain/mensajes.types';
import {
  GestionContenidoException,
  type CodigoGestionContenido,
} from '../../application/exceptions/gestion-contenido.exception';
import { MensajesNotificacionPort } from '../../application/ports/mensajes-notificacion.port';
import type {
  ActualizarTerminosRestringidos,
  ConsultaMensajesNotificacion,
  CrearMensajeNotificacion,
  EditarMensajeNotificacion,
  PaginaMensajesNotificacion,
  ResultadoMensajeNotificacion,
  TerminosRestringidos,
} from '../../domain/results/mensajes-notificacion';

async function traducir<T>(
  operacion: () => Promise<T>,
  falloGuardado?: CodigoGestionContenido,
): Promise<T> {
  try {
    return await operacion();
  } catch (error) {
    if (error instanceof BancoMensajesError)
      throw new GestionContenidoException(
        error.codigo,
        error.terminosDetectados,
      ).conCausa(error);
    // Solo las escrituras tienen texto propio (RF-84 y RF-85).
    if (falloGuardado)
      throw new GestionContenidoException(falloGuardado).conCausa(error);
    throw error;
  }
}

/** M08 (RF-138) gestiona el banco delegando todas las reglas en M07. */
@Injectable()
export class M07MensajesNotificacionAdapter extends MensajesNotificacionPort {
  constructor(private readonly banco: GestionarBancoMensajesUseCase) {
    super();
  }

  async listar(
    consulta: ConsultaMensajesNotificacion,
  ): Promise<PaginaMensajesNotificacion> {
    const { offset, limit } = consulta;
    const { items, total } = await traducir(() =>
      this.banco.listar({
        tipo: consulta.tipo_mensaje,
        estado: consulta.estado,
        offset,
        limit,
      }),
    );
    return {
      items: items.map((m) => ({
        id_mensaje: m.idMensaje,
        estado: m.estado,
        tipo_mensaje: m.tipo,
        contenido_mensaje: m.contenido,
        momentos_entrega: m.momentos,
        fecha_actualizacion: m.actualizadoEn.toISOString(),
      })),
      total,
      offset,
      limit,
    };
  }

  crear(actor: string, entrada: CrearMensajeNotificacion) {
    return this.escribir(() =>
      this.banco.crear(actor, {
        tipo: entrada.tipo_mensaje,
        contenido: entrada.contenido_mensaje,
        momentos: entrada.momentos_entrega,
      }),
    );
  }

  editar(actor: string, id: string, entrada: EditarMensajeNotificacion) {
    return this.escribir(() =>
      this.banco.editar(actor, id, {
        tipo: entrada.tipo_mensaje,
        contenido: entrada.contenido_mensaje,
        momentos: entrada.momentos_entrega,
      }),
    );
  }

  activar(actor: string, id: string) {
    return this.escribir(() => this.banco.activar(actor, id));
  }

  inactivar(actor: string, id: string) {
    return this.escribir(() => this.banco.inactivar(actor, id));
  }

  async obtenerTerminos(): Promise<TerminosRestringidos> {
    const lista = await traducir(() => this.banco.obtenerTerminos());
    return {
      terminos: lista.terminos,
      fecha_actualizacion: lista.actualizadoEn.toISOString(),
      aplica_retroactivamente: false,
    };
  }

  async actualizarTerminos(
    actor: string,
    entrada: ActualizarTerminosRestringidos,
  ): Promise<TerminosRestringidos> {
    const resultado = await traducir(
      () => this.banco.actualizarTerminos(actor, entrada.terminos),
      'ERROR_GUARDAR_TERMINOS',
    );
    return {
      terminos: resultado.terminos,
      fecha_actualizacion: resultado.actualizadoEn.toISOString(),
      aplica_retroactivamente: false,
      mensajes_activos_afectados: resultado.afectados.map((m) => ({
        id_mensaje: m.idMensaje,
        contenido_mensaje: m.contenido,
        terminos_detectados: m.terminos,
        tipo_mensaje: m.tipo,
        momentos_entrega: m.momentos,
      })),
    };
  }

  private async escribir(
    operacion: () => Promise<{
      idMensaje: string;
      estado: ResultadoMensajeNotificacion['estado'];
    }>,
  ): Promise<ResultadoMensajeNotificacion> {
    const { idMensaje, estado } = await traducir(
      operacion,
      'ERROR_GUARDAR_MENSAJE',
    );
    return { id_mensaje: idMensaje, estado };
  }
}
