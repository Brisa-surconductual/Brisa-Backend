import { Injectable, Logger } from '@nestjs/common';
import { ActividadChatPort } from '../../../chat/application/ports/actividad-chat.port';
import type {
  CalculadorIndicadores,
  Indicador,
  ResultadoCalculo,
} from '../ports/calculador-indicadores';
import { InactividadRepository } from '../ports/inactividad.repository';

const TAMANO_LOTE = 100;

class ActividadChatNoDisponible extends Error {}

@Injectable()
export class EvaluarInactividadUseCase implements CalculadorIndicadores {
  readonly indicadores = ['INACTIVIDAD'] as const;
  private readonly logger = new Logger(EvaluarInactividadUseCase.name);

  constructor(
    private readonly repositorio: InactividadRepository,
    private readonly chat: ActividadChatPort,
  ) {}

  /** RF-56 atiende la reanudación al consolidar actividad. La evaluación diaria crea la alerta. */
  async calcular(
    idUsuario: string,
    _solicitados: Indicador[],
    ahora: Date,
  ): Promise<ResultadoCalculo> {
    const resuelta = await this.repositorio.resolver(idUsuario, ahora);
    return {
      indicadores: [
        {
          indicador: 'INACTIVIDAD',
          estado: 'ACTUALIZADO',
          version: 'RF-68_v2.1',
          evidencia: { accion: resuelta ? 'RESOLUCION' : 'SIN_CAMBIO' },
        },
      ],
    };
  }

  async ejecutarEvaluacionDiaria(ahora = new Date()): Promise<void> {
    let cursor: string | null = null;
    for (;;) {
      const participantes = await this.repositorio.listarUsuarios(
        ahora,
        cursor,
        TAMANO_LOTE,
      );
      for (const idUsuario of participantes) {
        try {
          await this.repositorio.evaluar(idUsuario, ahora, () =>
            this.chat
              .ultimaInteraccion(idUsuario, ahora)
              .catch((cause: unknown) => {
                throw new ActividadChatNoDisponible(
                  'Fuente de actividad no disponible.',
                  { cause },
                );
              }),
          );
        } catch (error) {
          this.logger.warn(
            'No fue posible evaluar la inactividad de un estudiante.',
          );
          try {
            await this.repositorio.registrarFalloProgramado(
              idUsuario,
              error instanceof ActividadChatNoDisponible
                ? 'FUENTE_NO_DISPONIBLE'
                : 'ERROR_PERSISTENCIA',
            );
          } catch {
            this.logger.error(
              'No fue posible auditar el fallo de la evaluación de inactividad.',
            );
          }
        }
      }
      if (participantes.length < TAMANO_LOTE) return;
      cursor = participantes[participantes.length - 1];
    }
  }
}
