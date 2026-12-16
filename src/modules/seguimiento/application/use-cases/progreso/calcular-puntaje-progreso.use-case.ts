import { Injectable } from '@nestjs/common';
import {
  PuntajeProgresoCalculador,
  VERSION_PUNTAJE_PROGRESO,
} from '../../../domain/progreso/puntaje-progreso.calculador';
import { ParametrosVigentesPort } from '../../ports/parametros-vigentes.port';
import type {
  FuentesPuntaje,
  PuntajeAGuardar,
} from '../../ports/progreso.repository';

/** RF-69 v2.1: puntaje de progreso de una unidad con sus valores ya definitivos. No persiste. */
@Injectable()
export class CalcularPuntajeProgresoUseCase {
  constructor(private readonly parametros: ParametrosVigentesPort) {}

  async execute(
    fuentes: FuentesPuntaje,
    sinParticipacion: boolean,
  ): Promise<PuntajeAGuardar> {
    const snapshot = await this.parametros.obtenerSnapshot();
    const resultado = PuntajeProgresoCalculador({
      tendencia: fuentes.tendencia?.valor ?? null,
      adherencia: fuentes.adherencia?.indice ?? null,
      distribucionEmocional: fuentes.distribucion,
      pesos: snapshot.PESOS_PROGRESO,
      tablaEmocional: snapshot.PUNTAJE_EMOCIONAL,
      sinParticipacion,
    });
    return {
      ...resultado,
      version_regla: VERSION_PUNTAJE_PROGRESO,
      parametros_usados: {
        PESOS_PROGRESO: snapshot.PESOS_PROGRESO,
        PUNTAJE_EMOCIONAL: snapshot.PUNTAJE_EMOCIONAL,
      },
      referencia_datos_fuente: {
        tendencia_consumo: fuentes.tendencia?.valor ?? null,
        indice_adherencia: fuentes.adherencia?.indice ?? null,
        sin_participacion: sinParticipacion,
      },
    };
  }
}
