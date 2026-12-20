import type { RolDestinatario } from '../../domain/entities/notificacion-historial.entity';

export interface DestinatarioAviso {
  idUsuario: string;
  rol: Exclude<RolDestinatario, 'ESTUDIANTE'>;
}

/** Lo que M-7 necesita leer de otros dominios para el aviso de RF-172. */
export abstract class DatosAvisoNuevoEstudiantePort {
  /** Usuarios ADMINISTRATIVO y COORDINADOR_PSI con la cuenta activa. */
  abstract listarDestinatarios(): Promise<DestinatarioAviso[]>;

  /** Código seudonimizado del estudiante; lo genera si aún no existe. */
  abstract obtenerCodigoParticipante(idEstudiante: string): Promise<string>;
}
