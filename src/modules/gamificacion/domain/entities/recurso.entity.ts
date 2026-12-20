import { exigir } from './reglas-comunes';
import { EstadoRecursoBrisa } from '../enums/estado-recurso-brisa.enum';
import { EtapaBrisa } from '../enums/etapa-brisa.enum';
import { ExpresionBrisa } from '../enums/expresion-brisa.enum';
import { TipoRecursoBrisa } from '../enums/tipo-recurso-brisa.enum';

export interface RecursoProps {
  readonly idRecurso: string;
  readonly tipo: TipoRecursoBrisa;
  readonly etapa: EtapaBrisa | null;
  readonly expresion: ExpresionBrisa | null;
  readonly nombre: string;
  readonly usoSugerido: string | null;
  readonly orden: number | null;
  readonly estado: EstadoRecursoBrisa;
  readonly idVersionPublicada: string | null;
  readonly fechaCreacion: Date;
  readonly fechaActualizacion: Date;
}

/** RF-169: pieza gráfica de Brisa; sus archivos viven en las versiones. */
export class Recurso {
  constructor(readonly datos: RecursoProps) {
    const conEtapa =
      datos.tipo === TipoRecursoBrisa.IMAGEN_ETAPA ||
      datos.tipo === TipoRecursoBrisa.RECURSO_DINAMICO_M06;
    exigir(
      conEtapa === (datos.etapa !== null) &&
        (datos.tipo === TipoRecursoBrisa.RECURSO_DINAMICO_M06) ===
          (datos.expresion !== null) &&
        (datos.tipo === TipoRecursoBrisa.ACCESORIO) === (datos.orden !== null),
      'RECURSO_INCOHERENTE',
      'La etapa, la expresión y el orden no corresponden al tipo de recurso.',
    );
    exigir(
      datos.estado !== EstadoRecursoBrisa.PUBLICADO ||
        datos.idVersionPublicada !== null,
      'PUBLICACION_SIN_VERSION',
      'Un recurso publicado necesita su versión publicada.',
    );
  }
}
