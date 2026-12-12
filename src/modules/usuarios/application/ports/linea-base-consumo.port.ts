export abstract class LineaBaseConsumoPort {
  abstract obtenerFrecuencia(idUsuario: string): Promise<number | null>;
}
