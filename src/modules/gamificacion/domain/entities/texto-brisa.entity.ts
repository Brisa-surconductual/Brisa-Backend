import { exigir, exigirVersion, tieneTexto } from './reglas-comunes';
import { CanalTexto } from '../enums/canal-texto.enum';
import { EstadoRecursoBrisa } from '../enums/estado-recurso-brisa.enum';
import { ResultadoValidacionLenguaje } from '../enums/resultado-validacion-lenguaje.enum';
import { SituacionVoz } from '../enums/situacion-voz.enum';
import { TonoVoz } from '../enums/tono-voz.enum';

export interface TextoBrisaProps {
  readonly idTexto: string;
  readonly idSerie: string;
  readonly version: number;
  readonly situacion: SituacionVoz;
  readonly tono: TonoVoz;
  readonly canal: CanalTexto;
  readonly texto: string;
  readonly estado: EstadoRecursoBrisa;
  readonly creadoPor: string;
  readonly resultadoValidacion: ResultadoValidacionLenguaje | null;
  readonly fechaCreacion: Date;
}

/** RF-167: versión de una frase de Brisa. */
export class TextoBrisa {
  constructor(readonly datos: TextoBrisaProps) {
    exigirVersion(datos.version);
    exigir(tieneTexto(datos.texto), 'TEXTO_VACIO', 'El texto es obligatorio.');
    exigir(
      datos.estado !== EstadoRecursoBrisa.PUBLICADO ||
        datos.resultadoValidacion === ResultadoValidacionLenguaje.APROBADO,
      'TEXTO_SIN_APROBAR',
      'Solo se publica un texto que pasó la validación de lenguaje.',
    );
  }
}
