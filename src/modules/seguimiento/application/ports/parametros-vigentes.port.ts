import type { ParametrosVigentes } from '../../domain/parametros-seguimiento';

/** Una lectura por cálculo. La copia devuelta se puede guardar con el resultado de RF-80. */
export abstract class ParametrosVigentesPort {
  abstract obtenerSnapshot(): Promise<ParametrosVigentes>;
}
