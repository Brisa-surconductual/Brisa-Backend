import type { EntradaSeguimientoDiario } from '../../../diario/domain/results/datos-diario-seguimiento';
import type {
  PendienteDiario,
  ResultadoConsolidacionDiario,
} from '../../domain/consolidacion-diario';
import type { DeteccionCravingPort } from './deteccion-craving.port';
import type { RecalculoPort } from './recalculo.port';

export interface ConsolidacionDiarioTransaccion {
  /** Bloquea el pendiente; false si ya no existe (atendido o suprimido). */
  tomarPendiente(idEntrada: string): Promise<boolean>;
  guardar(
    idUsuario: string,
    entrada: EntradaSeguimientoDiario,
  ): Promise<'EXITOSA' | 'OMITIDA'>;
  deteccion: DeteccionCravingPort;
  recalculo: RecalculoPort;
  registrarBitacora(resultado: ResultadoConsolidacionDiario): Promise<void>;
  quitarPendiente(idEntrada: string): Promise<void>;
}

export interface FalloConsolidacionDiario {
  idEntrada: string;
  /** Solo el tipo del error: el mensaje podría traer datos de la persona. */
  error: string;
  proximoIntento: Date;
  bitacora: ResultadoConsolidacionDiario | null;
}

export abstract class ConsolidacionDiarioPort {
  abstract ejecutar<T>(
    operacion: (tx: ConsolidacionDiarioTransaccion) => Promise<T>,
  ): Promise<T>;
  abstract listarPendientes(
    ahora: Date,
    limite: number,
  ): Promise<PendienteDiario[]>;
  abstract registrarFallo(fallo: FalloConsolidacionDiario): Promise<void>;
}
