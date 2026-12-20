import { exigir, exigirVersion, tieneTexto } from './reglas-comunes';

export interface RecursoVersionProps {
  readonly idVersion: string;
  readonly idRecurso: string;
  readonly version: number;
  readonly claveObjeto: string;
  readonly variantes: Readonly<Record<string, string>> | null;
  readonly textoAlternativo: string | null;
  readonly pesoKb: number;
  readonly creadoPor: string;
  readonly fechaCreacion: Date;
}

/** RF-169: archivo de una versión de un recurso. */
export class RecursoVersion {
  constructor(readonly datos: RecursoVersionProps) {
    exigirVersion(datos.version);
    exigir(datos.pesoKb > 0, 'PESO_INVALIDO', 'El peso debe ser positivo.');
    exigir(
      datos.textoAlternativo === null || tieneTexto(datos.textoAlternativo),
      'TEXTO_VACIO',
      'El texto alternativo no puede estar en blanco.',
    );
  }
}
