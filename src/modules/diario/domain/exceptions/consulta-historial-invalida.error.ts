export class ConsultaHistorialInvalidaError extends Error {
  constructor() {
    super('Los parámetros de consulta no son válidos.');
  }
}
