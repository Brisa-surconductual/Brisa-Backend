import type { RegistroBitacora } from '../../domain/entities/registro-bitacora.entity';

export abstract class ColaBitacoraPort {
  /** Lanza si la cola no está disponible: quien llama decide la alternativa. */
  abstract encolar(registro: RegistroBitacora): Promise<void>;
}
