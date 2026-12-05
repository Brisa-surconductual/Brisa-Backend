import { Injectable, Logger } from '@nestjs/common';
import { EventosDiarioChatPort } from '../../../chat/application/ports/eventos-diario-chat.port';
import { UnidadVigenteDiarioPort } from '../../../cronograma/application/ports/unidad-vigente-diario.port';
import { SugerenciasDiarioRepository } from '../../domain/repositories/sugerencias-diario.repository';
import type {
  EventoSugerenciaDiario,
  NubeSugeridaDiario,
  OcurrenciaSugerenciaDiario,
  OrigenEvaluacionDiario,
} from '../../domain/results/sugerencia-diario';

@Injectable()
export class EvaluarSugerenciasDiarioUseCase {
  private readonly logger = new Logger(EvaluarSugerenciasDiarioUseCase.name);

  constructor(
    private readonly sugerencias: SugerenciasDiarioRepository,
    private readonly chat: EventosDiarioChatPort,
    private readonly cronograma: UnidadVigenteDiarioPort,
  ) {}

  async execute(
    idUsuario: string,
    origen: OrigenEvaluacionDiario,
  ): Promise<NubeSugeridaDiario | null> {
    if (!(await this.sugerencias.tieneConsentimiento(idUsuario))) return null;

    const ahora = new Date();
    const fuentes = await Promise.allSettled([
      this.chat.ultimoConsumoReportado(idUsuario, ahora),
      this.chat.ultimaSesionCompletada(idUsuario, ahora),
      this.cronograma.nuevaUnidadVigente(idUsuario, ahora),
    ]);
    const eventos: EventoSugerenciaDiario[] = [
      'CONSUMO_REPORTADO',
      'SESION_COMPLETADA',
      'NUEVA_UNIDAD_TEMPORAL',
    ];
    const ocurrencias: OcurrenciaSugerenciaDiario[] = [];
    fuentes.forEach((resultado, indice) => {
      const evento = eventos[indice];
      if (resultado.status === 'rejected') {
        this.logger.warn(`No se pudo consultar la señal de Diario ${evento}.`);
      } else if (resultado.value) {
        ocurrencias.push({ ...resultado.value, evento });
      }
    });
    return this.sugerencias.evaluar(
      idUsuario,
      ocurrencias,
      origen === 'LOGIN' || origen === 'REAPERTURA',
      ahora,
    );
  }
}
