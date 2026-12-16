import { Injectable } from '@nestjs/common';
import { ProgresoRepository } from '../../ports/progreso.repository';

export type ResultadoRetroalimentacion =
  'GENERADA' | 'EXISTENTE' | 'SIN_PLANTILLA';

export const VERSION_RETROALIMENTACION = 'RF-74_v1.2';

/** RF-74 v1.2: mensaje de la plantilla vigente del nivel; uno por unidad, sin reescribirse. */
@Injectable()
export class GenerarRetroalimentacionUseCase {
  constructor(private readonly repositorio: ProgresoRepository) {}

  async execute(
    idUsuario: string,
    idUnidad: string,
    nivel: string,
    ahora: Date,
  ): Promise<ResultadoRetroalimentacion> {
    const plantilla = await this.repositorio.plantillaVigente(nivel);
    if (!plantilla) return 'SIN_PLANTILLA';
    const nueva = await this.repositorio.registrarRetroalimentacion(
      idUsuario,
      idUnidad,
      nivel,
      plantilla,
      {
        version_regla: VERSION_RETROALIMENTACION,
        parametros_usados: { version_plantilla: plantilla.version },
        referencia_datos_fuente: { nivel, id_unidad_temporal: idUnidad },
      },
      ahora,
    );
    return nueva ? 'GENERADA' : 'EXISTENTE';
  }
}
