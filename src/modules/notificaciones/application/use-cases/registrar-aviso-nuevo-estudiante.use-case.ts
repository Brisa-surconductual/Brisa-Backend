import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { EquipoPsicologiaPort } from '../../../usuarios/application/ports/equipo-psicologia.port';
import { RegistrarNotificacionHistorialUseCase } from './registrar-notificacion-historial.use-case';

export const TEXTO_NUEVO_ESTUDIANTE =
  'Un nuevo estudiante completó su registro.';

/**
 * RF-95: un aviso NUEVO_ESTUDIANTE por cada integrante activo del equipo.
 * `idEvento` es el id del evento de registro; el estudiante no figura en el
 * historial de ninguna manera.
 */
@Injectable()
export class RegistrarAvisoNuevoEstudianteUseCase {
  private readonly logger = new Logger(
    RegistrarAvisoNuevoEstudianteUseCase.name,
  );

  constructor(
    private readonly equipo: EquipoPsicologiaPort,
    private readonly registrar: RegistrarNotificacionHistorialUseCase,
  ) {}

  async execute(idEvento: string): Promise<void> {
    const integrantes = await this.equipo.listarActivos();
    if (integrantes.length === 0) {
      this.logger.warn(
        'No hay integrantes activos del equipo para el aviso de registro.',
      );
      return;
    }
    // Un integrante con error no debe dejar sin aviso a los demás.
    const resultados = await Promise.allSettled(
      integrantes.map((i) =>
        this.registrar.execute({
          idNotificacion: randomUUID(),
          idUsuario: i.idUsuario,
          rolDestinatario: i.rol,
          tipoMensaje: 'NUEVO_ESTUDIANTE',
          idMensaje: null,
          texto: TEXTO_NUEVO_ESTUDIANTE,
          evento: 'REGISTRO_COMPLETADO',
          idEvento,
          destino: null,
          estadoEntrega: 'GENERADA',
          causa: null,
        }),
      ),
    );
    const fallidos = resultados.filter(
      (r): r is PromiseRejectedResult => r.status === 'rejected',
    );
    if (fallidos.length > 0) {
      const motivo = fallidos
        .map((r) =>
          r.reason instanceof Error ? r.reason.message : 'desconocido',
        )
        .join('; ');
      this.logger.warn(
        `No se registró el aviso de nuevo estudiante para ${fallidos.length} integrante(s) del equipo: ${motivo}`,
      );
      // Los registros exitosos quedan guardados; el siguiente intento se deduplica en RF-95.
      throw new AggregateError(
        fallidos.map((r): unknown => r.reason),
        'No se registraron todos los avisos de nuevo estudiante.',
      );
    }
  }
}
