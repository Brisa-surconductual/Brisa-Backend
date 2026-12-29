import { exigir, exigirVersion, tieneTexto } from './reglas-comunes';
import { EstadoCapitulo } from '../enums/estado-capitulo.enum';
import { EtapaBrisa } from '../enums/etapa-brisa.enum';
import { ExpresionBrisa } from '../enums/expresion-brisa.enum';

export interface ContenidoCapituloProps {
  readonly idContenido: string;
  readonly idCapitulo: string;
  readonly version: number;
  readonly estado: EstadoCapitulo;
  readonly titulo: string | null;
  readonly textoHistoria: string | null;
  readonly mensajeTerapeutico: string | null;
  readonly etapa: EtapaBrisa | null;
  readonly expresion: ExpresionBrisa | null;
  readonly accesorios: readonly string[];
  readonly idVersionEscenario: string | null;
  readonly creadoPor: string;
  readonly fechaPublicacion: Date | null;
  readonly fechaCreacion: Date;
  readonly fechaActualizacion: Date;
}

export function contenidoCompleto(
  datos: Pick<
    ContenidoCapituloProps,
    | 'titulo'
    | 'textoHistoria'
    | 'mensajeTerapeutico'
    | 'etapa'
    | 'expresion'
    | 'idVersionEscenario'
  >,
): boolean {
  return (
    tieneTexto(datos.titulo) &&
    tieneTexto(datos.textoHistoria) &&
    tieneTexto(datos.mensajeTerapeutico) &&
    datos.etapa !== null &&
    datos.expresion !== null &&
    datos.idVersionEscenario !== null
  );
}

/** RF-114: una versión de la semana de la historia. */
export class ContenidoCapitulo {
  constructor(readonly datos: ContenidoCapituloProps) {
    exigirVersion(datos.version);
    exigir(
      datos.estado !== EstadoCapitulo.PUBLICADO ||
        (contenidoCompleto(datos) && datos.fechaPublicacion !== null),
      'CONTENIDO_INCOMPLETO',
      'No se puede publicar un capítulo con contenido incompleto.',
    );
  }
}
