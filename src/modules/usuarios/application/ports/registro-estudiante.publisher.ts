export const ESTUDIANTE_REGISTRADO = 'usuarios.estudiante-registrado';

/** Carga del evento: `idEvento` identifica el registro sin revelar al estudiante. */
export interface EstudianteRegistradoPayload {
  idUsuario: string;
  idEvento: string;
}

export abstract class RegistroEstudiantePublisher {
  abstract publicar(idUsuario: string): Promise<void>;
}
