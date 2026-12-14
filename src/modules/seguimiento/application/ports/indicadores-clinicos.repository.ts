import type { AsociacionEmocionCravingCalculador } from '../../domain/craving-emocion/asociacion-emocion-craving.calculador';
import type {
  PromedioCravingUnidadCalculador,
  TendenciaCravingUnidadCalculador,
} from '../../domain/craving-emocion/craving-unidad.calculador';
import type { DistribucionEmocionalCalculador } from '../../domain/craving-emocion/distribucion-emocional.calculador';
import type {
  AgrupacionEmocional,
  EntradaEmocional,
  RegistroCraving,
} from '../../domain/craving-emocion/indicadores-clinicos';
import type { PatronesCravingCalculador } from '../../domain/craving-emocion/patrones-craving.calculador';

export interface DatosClinicos {
  diario: EntradaEmocional[];
  craving: RegistroCraving[];
}

export interface CalculoIndicadoresClinicos {
  patrones: ReturnType<typeof PatronesCravingCalculador>;
  distribuciones: (ReturnType<typeof DistribucionEmocionalCalculador> & {
    periodo_referencia: string;
  })[];
  cravingPorUnidad: (ReturnType<typeof PromedioCravingUnidadCalculador> &
    ReturnType<typeof TendenciaCravingUnidadCalculador> & {
      id_unidad_temporal: string;
      id_unidad_referencia: string | null;
    })[];
  asociacion: ReturnType<typeof AsociacionEmocionCravingCalculador>;
  agrupacion: AgrupacionEmocional;
  minimo: number;
  umbral: number;
}

export abstract class IndicadoresClinicosRepository {
  abstract procesarSiguiente(
    calcular: (
      idUsuario: string,
      datos: DatosClinicos,
      ahora: Date,
    ) => Promise<CalculoIndicadoresClinicos>,
  ): Promise<boolean>;
}
