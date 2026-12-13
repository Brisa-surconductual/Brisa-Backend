import { UnidadesConsumoService } from './services/unidades-consumo.service';
import { ActualizarParametroSeguimientoUseCase } from './use-cases/actualizar-parametro-seguimiento.use-case';
import { CalcularConsumoUseCase } from './use-cases/calcular-consumo.use-case';
import { CalcularAdherenciaUseCase } from './use-cases/calcular-adherencia.use-case';
import { ConsultarAdherenciaGlobalUseCase } from './use-cases/consultar-adherencia-global.use-case';
import { ConsultarFrecuenciaConsumoUseCase } from './use-cases/consultar-frecuencia-consumo.use-case';
import { ConsultarParametrosSeguimientoUseCase } from './use-cases/consultar-parametros-seguimiento.use-case';

export const SeguimientoApplicationProviders = [
  UnidadesConsumoService,
  ActualizarParametroSeguimientoUseCase,
  CalcularConsumoUseCase,
  CalcularAdherenciaUseCase,
  ConsultarAdherenciaGlobalUseCase,
  ConsultarFrecuenciaConsumoUseCase,
  ConsultarParametrosSeguimientoUseCase,
];
