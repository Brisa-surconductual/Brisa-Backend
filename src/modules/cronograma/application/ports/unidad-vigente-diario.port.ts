export abstract class UnidadVigenteDiarioPort {
  abstract nuevaUnidadVigente(
    idUsuario: string,
    hasta: Date,
  ): Promise<{ clave: string; fecha: Date } | null>;
}
