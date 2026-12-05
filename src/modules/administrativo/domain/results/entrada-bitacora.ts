import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import type { EstadoAccion } from '../enums/estado-accion.enum';

/**
 * Quién realizó la acción registrada. El personal se identifica por su correo
 * y el estudiante solo por su seudónimo: su correo nunca sale en la bitácora.
 */
export type ActorBitacora =
  | {
      rol: typeof Rol.ADMINISTRATIVO | typeof Rol.COORDINADOR_PSI;
      correo_electronico: string | null;
    }
  | { rol: typeof Rol.ESTUDIANTE; codigo_participante: string | null };

/** Fila de la bitácora tal como se consulta (RF-123). */
export interface EntradaBitacora {
  id_auditoria: string;
  accion: string;
  recurso_afectado: string;
  id_recurso: string | null;
  direccion_ip: string;
  marca_temporal: Date;
  estado_accion: EstadoAccion;
  /** `null` si el intento no tuvo identidad válida o el usuario ya no existe. */
  actor: ActorBitacora | null;
}

export interface DatosActorBitacora {
  rol: string | null;
  correo: string | null;
  codigo: string | null;
}

function esRol(valor: string | null): valor is Rol {
  return Object.values<string | null>(Rol).includes(valor);
}

/** Aplica la regla de privacidad del actor visible en la bitácora. */
export function actorBitacora({
  rol,
  correo,
  codigo,
}: DatosActorBitacora): ActorBitacora | null {
  if (!esRol(rol)) return null;
  if (rol === Rol.ESTUDIANTE) return { rol, codigo_participante: codigo };
  return { rol, correo_electronico: correo };
}
