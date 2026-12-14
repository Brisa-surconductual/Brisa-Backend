import { Injectable } from '@nestjs/common';
import { setTimeout as esperar } from 'node:timers/promises';
import { ModalidadConversacional } from '../../../chat/domain/enums/modalidad-conversacional-enum';
import {
  PENDIENTE_PERFIL,
  PerfilClinicoVigentePort,
} from '../../../chat/application/ports/perfil-clinico-vigente.port';
import { VariablesEtiquetadasPort } from '../../../chat/application/ports/variables-etiquetadas.port';
import {
  ConsolidacionChatPort,
  type ConsolidacionChatTransaccion,
} from '../ports/consolidacion-chat.port';
import {
  estadoDeCierre,
  instanteVariable,
  type ResultadoConsolidacion,
  type SesionConsolidable,
  type SolicitudConsolidacion,
} from '../../domain/consolidacion-chat';

const demoras = [250, 500, 1000];

@Injectable()
export class ConsolidarSesionChatUseCase {
  constructor(
    private readonly variables: VariablesEtiquetadasPort,
    private readonly perfil: PerfilClinicoVigentePort,
    private readonly repositorio: ConsolidacionChatPort,
  ) {}

  async execute(
    solicitud: SolicitudConsolidacion,
  ): Promise<ResultadoConsolidacion | null> {
    for (const demora of demoras) {
      try {
        return await this.consolidar(solicitud);
      } catch {
        await esperar(demora);
      }
    }

    try {
      return await this.consolidar(solicitud);
    } catch {
      const resultado: ResultadoConsolidacion = {
        id_sesion: solicitud.id_sesion,
        id_usuario: solicitud.id_usuario,
        tipo_sesion: solicitud.origen === 'SOS' ? 'SOS' : 'REGULAR',
        estado_cierre: estadoDeCierre(solicitud.origen),
        variables_nuevas: 0,
        resultado: 'FALLIDA',
        timestamp: new Date().toISOString(),
      };
      // Si tampoco se puede guardar el pendiente, BullMQ conserva el trabajo en el outbox.
      await this.repositorio.dejarPendiente(solicitud, resultado);
      return resultado;
    }
  }

  private async consolidar(solicitud: SolicitudConsolidacion) {
    const sesion = await this.preparar(solicitud);
    return this.repositorio.ejecutar(async (tx) => {
      if (sesion === null) {
        await tx.quitarPendiente(solicitud);
        return null;
      }

      const { resultado, variablesNuevas } = await tx.guardar(sesion);
      if (resultado.resultado === 'EXITOSA') {
        await this.entregarCraving(tx, solicitud, variablesNuevas);
        await tx.recalculo.encolar(
          sesion.id_usuario,
          solicitud.origen === 'SOS' ? 'SOS_ACTIVADO' : 'NUEVA_SESION_CHAT',
          sesion.id_sesion,
        );
        await tx.registrarBitacora(solicitud, resultado);
      }
      await tx.quitarPendiente(solicitud);
      return resultado;
    });
  }

  private async preparar(
    solicitud: SolicitudConsolidacion,
  ): Promise<SesionConsolidable | null> {
    const sesion = await this.variables.obtenerParaConsolidacion(
      solicitud.id_sesion,
      solicitud.id_usuario,
    );
    if (sesion === null) return null;

    switch (solicitud.origen) {
      case 'ABANDONO': {
        if (
          sesion.modalidad === ModalidadConversacional.SOS ||
          !['ACTIVA', 'PAUSADA'].includes(sesion.estado)
        )
          return null;
        const corte = Date.parse(solicitud.anterior_a);
        if (sesion.fecha_ultima_interaccion.getTime() >= corte) return null;
        const apertura = await this.variables.obtenerAperturaNodo(sesion);
        if (apertura !== null && apertura.getTime() >= corte) return null;
        return {
          ...sesion,
          origen: solicitud.origen,
          fecha_fin: sesion.fecha_ultima_interaccion,
        };
      }
      case 'RESPUESTA':
        // Si la sesión ya cerró, la consolida el evento de cierre.
        if (
          sesion.modalidad === ModalidadConversacional.SOS ||
          !['ACTIVA', 'PAUSADA'].includes(sesion.estado)
        )
          return null;
        return {
          ...sesion,
          origen: solicitud.origen,
          fecha_fin: sesion.fecha_ultima_interaccion,
        };
      case 'SOS':
        if (
          sesion.modalidad !== ModalidadConversacional.SOS ||
          sesion.fecha_fin_sos === null
        )
          return null;
        return {
          ...sesion,
          origen: solicitud.origen,
          fecha_fin: sesion.fecha_fin_sos,
        };
      case 'CIERRE_SESION': {
        if (
          sesion.modalidad === ModalidadConversacional.SOS ||
          sesion.estado !== 'COMPLETADA'
        )
          return null;
        if (
          sesion.modalidad === ModalidadConversacional.PERSONALIZADA &&
          (sesion.tipo_dependencia === null || sesion.tipo_craving === null)
        ) {
          // Los datos fijados en la sesión conservan prioridad. RF-39B cubre datos antiguos incompletos.
          const perfil = await this.perfil.obtener(sesion.id_usuario);
          if (
            perfil.tipo_dependencia === PENDIENTE_PERFIL ||
            perfil.tipo_craving === PENDIENTE_PERFIL
          )
            throw new Error(
              'La sesión personalizada carece de perfil clínico.',
            );
          sesion.tipo_dependencia ??= perfil.tipo_dependencia;
          sesion.tipo_craving ??= perfil.tipo_craving;
        }
        return {
          ...sesion,
          origen: solicitud.origen,
          fecha_fin: new Date(solicitud.timestamp),
        };
      }
    }
  }

  private async entregarCraving(
    tx: ConsolidacionChatTransaccion,
    solicitud: SolicitudConsolidacion,
    variables: SesionConsolidable['variables'],
  ): Promise<void> {
    const sesion = {
      idUsuario: solicitud.id_usuario,
      idRegistro: solicitud.id_sesion,
    };
    if (solicitud.origen === 'SOS') {
      await tx.deteccion.evaluar({
        ...sesion,
        origen: 'SOS',
        nivelOriginal: solicitud.nivel_craving_reportado,
        fecha: new Date(solicitud.timestamp),
      });
    }
    for (const variable of variables) {
      if (
        variable.codigo !== 'NIVEL_CRAVING' ||
        typeof variable.valor !== 'number'
      )
        continue;
      await tx.deteccion.evaluar({
        ...sesion,
        origen: 'CHAT',
        nivelOriginal: variable.valor,
        fecha: instanteVariable(variable),
      });
    }
  }
}
