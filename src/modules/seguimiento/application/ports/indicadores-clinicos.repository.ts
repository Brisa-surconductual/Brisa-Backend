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
  diario: (EntradaEmocional & { instante: Date })[];
  craving: (RegistroCraving & { instante: Date })[];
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

/** Cada indicador se guarda por separado para que un fallo no arrastre al resto (RF-56). */
export abstract class IndicadoresClinicosRepository {
  abstract leerDatos(idUsuario: string): Promise<DatosClinicos>;
  abstract guardarPatrones(
    idUsuario: string,
    ahora: Date,
    patrones: CalculoIndicadoresClinicos['patrones'],
    minimo: number,
  ): Promise<void>;
  abstract guardarDistribuciones(
    idUsuario: string,
    ahora: Date,
    agrupacion: AgrupacionEmocional,
    distribuciones: CalculoIndicadoresClinicos['distribuciones'],
  ): Promise<void>;
  abstract guardarCravingPorUnidad(
    idUsuario: string,
    ahora: Date,
    filas: CalculoIndicadoresClinicos['cravingPorUnidad'],
    umbral: number,
  ): Promise<void>;
  abstract guardarAsociacion(
    idUsuario: string,
    ahora: Date,
    asociacion: CalculoIndicadoresClinicos['asociacion'],
    minimo: number,
  ): Promise<void>;
}
