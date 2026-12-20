import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { EventoRegistroCompletado } from '../../../../shared/application/contracts/registro-completado';
import {
  segundosDeVigenciaRestantes,
  textoNuevoEstudiante,
} from '../../domain/policies/aviso-nuevo-estudiante';
import { SuscripcionesPushRepository } from '../../domain/repositories/suscripciones-push.repository';
import {
  DatosAvisoNuevoEstudiantePort,
  type DestinatarioAviso,
} from '../ports/datos-aviso-nuevo-estudiante.port';
import { codigoDeError } from '../support/codigo-de-error';
import { ActualizarEstadoNotificacionUseCase } from './actualizar-estado-notificacion.use-case';
import { EnviarNotificacionPushUseCase } from './enviar-notificacion-push.use-case';
import { RegistrarNotificacionHistorialUseCase } from './registrar-notificacion-historial.use-case';
import { SincronizarHistorialEnvioUseCase } from './sincronizar-historial-envio.use-case';

/**
 * RF-172: registra (RF-95) y envía (RF-94) un aviso por cada integrante activo
 * del equipo. No pasa por límite diario, intervalo, franjas, bloqueo SOS ni
 * banco de mensajes. El historial solo guarda el código de participante.
 */
@Injectable()
export class DespacharAvisoNuevoEstudianteUseCase {
  private readonly logger = new Logger(
    DespacharAvisoNuevoEstudianteUseCase.name,
  );

  constructor(
    private readonly datos: DatosAvisoNuevoEstudiantePort,
    private readonly registrar: RegistrarNotificacionHistorialUseCase,
    private readonly actualizar: ActualizarEstadoNotificacionUseCase,
    private readonly suscripciones: SuscripcionesPushRepository,
    private readonly enviar: EnviarNotificacionPushUseCase,
    private readonly sincronizar: SincronizarHistorialEnvioUseCase,
  ) {}

  async execute(evento: EventoRegistroCompletado): Promise<void> {
    const destinatarios = await this.datos.listarDestinatarios();
    if (destinatarios.length === 0) {
      this.logger.warn(
        'No hay integrantes activos del equipo para el aviso de registro.',
      );
      return;
    }
    const texto = textoNuevoEstudiante(
      await this.datos.obtenerCodigoParticipante(evento.id_usuario_estudiante),
    );
    // Un integrante con error no debe dejar sin aviso a los demás.
    const resultados = await Promise.allSettled(
      destinatarios.map((d) => this.avisar(d, texto, evento)),
    );
    const fallidos = resultados.filter(
      (r): r is PromiseRejectedResult => r.status === 'rejected',
    );
    if (fallidos.length > 0) {
      const motivo = fallidos.map((r) => codigoDeError(r.reason)).join(', ');
      this.logger.warn(
        `No se completó el aviso de nuevo estudiante para ${fallidos.length} integrante(s) del equipo: ${motivo}`,
      );
      // Lo ya registrado queda guardado; el siguiente intento se deduplica en RF-95.
      throw new AggregateError(
        fallidos.map((r): unknown => r.reason),
        'No se completaron todos los avisos de nuevo estudiante.',
      );
    }
  }

  private async avisar(
    { idUsuario, rol }: DestinatarioAviso,
    texto: string,
    evento: EventoRegistroCompletado,
  ): Promise<void> {
    const { notificacion } = await this.registrar.execute({
      idNotificacion: randomUUID(),
      idUsuario,
      rolDestinatario: rol,
      tipoMensaje: 'NUEVO_ESTUDIANTE',
      idMensaje: null,
      texto,
      evento: 'REGISTRO_COMPLETADO',
      idEvento: evento.id_evento_registro,
      destino: 'PARTICIPANTES',
      estadoEntrega: 'GENERADA',
      causa: null,
    });
    // Apagado (NO_ENVIADA, RF-96) o ya atendido en un intento anterior.
    if (notificacion.estadoEntrega !== 'GENERADA') return;

    const { idNotificacion } = notificacion;
    const dispositivos = await this.suscripciones.listarDeUsuario(idUsuario);
    if (dispositivos.length === 0) {
      await this.actualizar.execute({
        idNotificacion,
        estado: 'NO_ENVIADA',
        causa: 'SUSCRIPCION_NO_REGISTRADA',
      });
      return;
    }
    await this.actualizar.execute({ idNotificacion, estado: 'PENDIENTE' });
    const resultado = await this.enviar.execute({
      idNotificacion,
      idUsuario,
      payload: { cuerpo: notificacion.texto, destino: 'PARTICIPANTES' },
      ttlSegundos: segundosDeVigenciaRestantes(evento.fecha_registro_completo),
    });
    await this.sincronizar.execute(resultado);
  }
}
