import { Injectable, Logger } from '@nestjs/common';
import {
  NivelProgresoClasificador,
  VERSION_NIVEL_PROGRESO,
} from '../../../domain/progreso/nivel-progreso.clasificador';
import { ParametrosVigentesPort } from '../../ports/parametros-vigentes.port';
import type {
  NivelAGuardar,
  PuntajeAGuardar,
} from '../../ports/progreso.repository';

/** RF-70 v1.3: nivel de progreso a partir del puntaje de RF-69. No persiste. */
@Injectable()
export class ClasificarNivelProgresoUseCase {
  private readonly logger = new Logger(ClasificarNivelProgresoUseCase.name);

  constructor(private readonly parametros: ParametrosVigentesPort) {}

  async execute(
    puntaje: Pick<PuntajeAGuardar, 'puntaje' | 'causa'>,
  ): Promise<NivelAGuardar> {
    const snapshot = await this.parametros.obtenerSnapshot();
    const c = NivelProgresoClasificador(
      puntaje.puntaje,
      puntaje.causa,
      snapshot.CLASIFICACION_PROGRESO,
    );
    if (c.rangos_por_defecto)
      this.logger.warn(
        'RF-70: CLASIFICACION_PROGRESO no es válida; se usaron los rangos por defecto.',
      );
    return {
      nivel: c.nivel,
      causa: c.causa,
      puntaje: c.puntaje,
      rangos_aplicados: [...c.rangos_aplicados],
      version_regla: VERSION_NIVEL_PROGRESO,
      parametros_usados: {
        CLASIFICACION_PROGRESO: snapshot.CLASIFICACION_PROGRESO,
        rangos_por_defecto: c.rangos_por_defecto,
      },
      referencia_datos_fuente: {
        puntaje: puntaje.puntaje,
        causa: puntaje.causa,
      },
    };
  }
}
