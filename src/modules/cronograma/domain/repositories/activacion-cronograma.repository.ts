import { Cronograma } from '../entities/cronograma.entity';

export interface EstructuraActivacionCronograma {
  cronograma: Cronograma;
  unidades: {
    id_unidad_temporal: string;
    nombre_unidad: string;
    orden_unidad: number;
    fecha_inicio: Date;
    fecha_fin: Date;
    contenidos_cronograma: {
      contenidos: {
        nombre_contenido: string;
        recursos_contenido: {
          recursos_modulos_destino: { modulos_sistema: { activo: boolean } }[];
        }[];
      };
      orden_contenido: number | null;
      fecha_inicio_disponibilidad: Date | null;
      fecha_fin_disponibilidad: Date | null;
    }[];
  }[];
}

export abstract class ActivacionCronogramaRepository {
  // La lectura, validación y activación comparten una transacción.
  abstract activar(
    idCronograma: string,
    validar: (estructura: EstructuraActivacionCronograma) => void,
  ): Promise<Cronograma>;
}
