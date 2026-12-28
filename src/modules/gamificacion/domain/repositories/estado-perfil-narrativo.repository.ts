export abstract class EstadoPerfilNarrativoRepository {
  abstract tienePerfilActivo(idUsuario: string): Promise<boolean>;
}
