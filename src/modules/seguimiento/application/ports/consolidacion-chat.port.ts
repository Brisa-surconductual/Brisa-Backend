import type { VariableParaConsolidacion } from '../../../chat/application/ports/variables-etiquetadas.port';
import type {
  ResultadoConsolidacion,
  SesionConsolidable,
  SolicitudConsolidacion,
} from '../../domain/consolidacion-chat';
import type { DeteccionCravingPort } from './deteccion-craving.port';
import type { RecalculoPort } from './recalculo.port';

export interface ConsolidacionChatTransaccion {
  guardar(sesion: SesionConsolidable): Promise<{
    resultado: ResultadoConsolidacion;
    variablesNuevas: VariableParaConsolidacion[];
  }>;
  deteccion: DeteccionCravingPort;
  recalculo: RecalculoPort;
  registrarBitacora(
    solicitud: SolicitudConsolidacion,
    resultado: ResultadoConsolidacion,
  ): Promise<void>;
  quitarPendiente(solicitud: SolicitudConsolidacion): Promise<void>;
}

export abstract class ConsolidacionChatPort {
  abstract ejecutar<T>(
    operacion: (tx: ConsolidacionChatTransaccion) => Promise<T>,
  ): Promise<T>;
  abstract dejarPendiente(
    solicitud: SolicitudConsolidacion,
    resultado: ResultadoConsolidacion,
  ): Promise<void>;
  abstract listarPendientes(
    ahora: Date,
    limite: number,
  ): Promise<SolicitudConsolidacion[]>;
  abstract excluirAbandonosProcesados(
    idsSesion: string[],
  ): Promise<Set<string>>;
  abstract obtenerHorasAbandono(): Promise<number>;
  abstract retroetiquetarProvisionales(): Promise<void>;
}
