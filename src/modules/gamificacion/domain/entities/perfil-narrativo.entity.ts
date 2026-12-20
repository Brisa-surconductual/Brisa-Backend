import { exigir } from './reglas-comunes';
import { EstadoPerfil } from '../enums/estado-perfil.enum';
import { EtapaBrisa } from '../enums/etapa-brisa.enum';
import { FaseNarrativa } from '../enums/fase-narrativa.enum';

export interface PerfilNarrativoProps {
  readonly idPerfil: string;
  readonly idUsuario: string;
  readonly estado: EstadoPerfil;
  readonly fase: FaseNarrativa;
  readonly idCapituloActivo: string | null;
  readonly etapa: EtapaBrisa;
  readonly desfaseUnidades: number;
  readonly fechaInicializacion: Date;
  readonly fechaGraduacion: Date | null;
  readonly fechaActualizacion: Date;
}

/** RF-104: estado de la historia; uno por usuario. */
export class PerfilNarrativo {
  constructor(readonly datos: PerfilNarrativoProps) {
    exigir(
      Number.isInteger(datos.desfaseUnidades) && datos.desfaseUnidades >= 0,
      'DESFASE_INVALIDO',
      'El desfase no puede ser negativo.',
    );
    exigir(
      (datos.estado === EstadoPerfil.GRADUADO) ===
        (datos.fechaGraduacion !== null),
      'GRADUACION_INCOHERENTE',
      'Solo un perfil graduado tiene fecha de graduación.',
    );
    exigir(
      datos.idCapituloActivo !== null ||
        (datos.fase === FaseNarrativa.INICIO &&
          datos.etapa === EtapaBrisa.SEMILLA),
      'PERFIL_SIN_CAPITULO_INCOHERENTE',
      'Sin capítulo activo el perfil está en la fase inicial y en semilla.',
    );
  }
}
