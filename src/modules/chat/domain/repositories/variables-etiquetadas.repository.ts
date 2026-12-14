import { ElementoEtiquetado } from '../entities/taxonomia/variable-taxonomia.entity';
import { ModalidadConversacional } from '../enums/modalidad-conversacional-enum';
import {
  TipoCravingClinico,
  TipoDependenciaClinica,
} from '../enums/perfil-clinico.enum';
import { EstadoEtiquetado } from '../enums/tipo-valor-variable.enum';

/** RF-30B: perfil clínico vigente en el momento de etiquetar. */
export interface SnapshotPerfilEtiquetado {
  readonly tipoDependencia: TipoDependenciaClinica | null;
  readonly tipoCraving: TipoCravingClinico | null;
}

/** RF-30B: fila inmutable de `chat.variables_etiquetadas`. */
export interface VariableEtiquetada {
  readonly idInteraccion: string;
  readonly idSesion: string;
  readonly idUsuario: string;
  readonly idNodo: string;
  readonly idVariable: string;
  readonly codigoVariable: string;
  readonly valor: unknown;
  readonly elementos: readonly ElementoEtiquetado[];
  readonly modalidad: ModalidadConversacional;
  readonly perfil: SnapshotPerfilEtiquetado;
  readonly estado: EstadoEtiquetado;
  readonly versionTaxonomia: string;
  readonly secuencia: number;
  readonly timestampInteraccion: Date;
}

export interface VariableEtiquetadaPersistida extends VariableEtiquetada {
  readonly fechaCreacionOrigen: Date;
}

export interface SesionParaSeguimiento {
  id_sesion: string;
  id_usuario: string;
  modalidad: ModalidadConversacional;
  tipo_dependencia: TipoDependenciaClinica | null;
  tipo_craving: TipoCravingClinico | null;
  fecha_inicio: Date;
  fecha_ultima_interaccion: Date;
  fecha_fin_sos: Date | null;
  estado: 'ACTIVA' | 'PAUSADA' | 'COMPLETADA' | 'ERROR_CONFIGURACION';
  id_unidad_flujo: string | null;
  dia_nodo_actual: number | null;
}

export type IdentidadSesionSeguimiento = Pick<
  SesionParaSeguimiento,
  'id_sesion' | 'id_usuario'
>;

/** Lectura de las variables etiquetadas (RF-53). */
export abstract class VariablesEtiquetadasRepository {
  /** Variables etiquetadas de la sesión, en orden de secuencia. */
  abstract listarPorSesion(
    idSesion: string,
  ): Promise<VariableEtiquetadaPersistida[]>;
  abstract obtenerSesion(
    idSesion: string,
    idUsuario: string,
  ): Promise<SesionParaSeguimiento | null>;
  abstract listarCandidatas(
    anterioresA: Date,
    despuesDe: string | null,
    limite: number,
  ): Promise<IdentidadSesionSeguimiento[]>;
  abstract obtenerAperturaNodo(
    sesion: SesionParaSeguimiento,
  ): Promise<Date | null>;
}
