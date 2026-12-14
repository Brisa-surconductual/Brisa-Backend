/** RF-75: cierre de las unidades terminadas de un estudiante. */
export abstract class CierresUnidadPort {
  /**
   * Registra, en orden y una sola vez, las unidades terminadas cuyos valores
   * de RF-58 y RF-67 ya son definitivos. Devuelve cuántas cerró.
   */
  abstract registrarDefinitivos(idUsuario: string): Promise<number>;
}
