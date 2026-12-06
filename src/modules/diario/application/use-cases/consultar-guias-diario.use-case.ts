import { Injectable, Logger } from '@nestjs/common';
import {
  GuiasDiarioPort,
  type GuiasUnidadDiario,
} from '../../../cronograma/application/ports/guias-diario.port';
import { RegistroDiarioRepository } from '../../domain/repositories/registro-diario.repository';
import type {
  GuiasDiario,
  TipoGuiaDiario,
} from '../../domain/results/guias-diario';

// RF-41: el banco del cronograma aún no guarda el tipo de cada guía.
const TIPO_GUIA_POR_DEFECTO: TipoGuiaDiario = 'PREGUNTA';

@Injectable()
export class ConsultarGuiasDiarioUseCase {
  private readonly logger = new Logger(ConsultarGuiasDiarioUseCase.name);

  constructor(
    private readonly diario: RegistroDiarioRepository,
    private readonly cronograma: GuiasDiarioPort,
  ) {}

  async execute(idUsuario: string): Promise<GuiasDiario> {
    // Exige consentimiento vigente (403) y da el máximo centralizado de guías.
    const { max_guias_visualizar: maximo } =
      await this.diario.configuracion(idUsuario);

    // Las guías son opcionales (RF-41): si el cronograma no responde, la
    // entrada se escribe igual, sin guías.
    let unidad: GuiasUnidadDiario | null = null;
    try {
      unidad = await this.cronograma.guiasUnidadActual(idUsuario, new Date());
    } catch {
      this.logger.warn('No se pudieron consultar las guías del Diario.');
    }

    return {
      id_unidad_temporal: unidad?.idUnidadTemporal ?? null,
      nombre_unidad: unidad?.nombreUnidad ?? null,
      maximo,
      items: (unidad?.guias ?? []).slice(0, maximo).map((guia) => ({
        id_guia: guia.idRecurso,
        tipo: TIPO_GUIA_POR_DEFECTO,
        texto: guia.texto,
      })),
    };
  }
}
