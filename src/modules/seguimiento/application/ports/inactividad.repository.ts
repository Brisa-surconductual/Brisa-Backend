export type MotivoFalloInactividad =
  'FUENTE_NO_DISPONIBLE' | 'ERROR_PERSISTENCIA';

export abstract class InactividadRepository {
  abstract listarUsuarios(
    hasta: Date,
    cursor: string | null,
    limite: number,
  ): Promise<string[]>;
  abstract evaluar(
    idUsuario: string,
    hasta: Date,
    consultarChat: () => Promise<Date | null>,
  ): Promise<void>;
  abstract resolver(idUsuario: string, hasta: Date): Promise<string | null>;
  abstract registrarFalloProgramado(
    idUsuario: string,
    motivo: MotivoFalloInactividad,
  ): Promise<void>;
}
