import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';
import type {
  DatosVistaAgregada,
  VistaAgregada,
} from '../../domain/results/vista-agregada';

/** La fuente no respondió; el cuerpo es la vista degradada (RF-132 a RF-134). */
export class VistaAgregadaNoDisponibleException extends ExcepcionInfraestructura {
  readonly tipo = 'NO_DISPONIBLE' as const;

  constructor(vista: VistaAgregada<DatosVistaAgregada>) {
    super(
      'Vista Agregada No Disponible Exception',
      'VISTA_AGREGADA_NO_DISPONIBLE',
      undefined,
      vista,
    );
  }
}
