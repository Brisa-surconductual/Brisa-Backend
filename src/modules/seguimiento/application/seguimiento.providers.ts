import { UnidadesConsumoService } from './services/unidades-consumo.service';
import { ActualizarParametroSeguimientoUseCase } from './use-cases/actualizar-parametro-seguimiento.use-case';
import { CalcularConsumoUseCase } from './use-cases/calcular-consumo.use-case';
import { CalcularIndicadoresClinicosUseCase } from './use-cases/calcular-indicadores-clinicos.use-case';
import { ConsultarFrecuenciaConsumoUseCase } from './use-cases/consultar-frecuencia-consumo.use-case';
import { ConsultarParametrosSeguimientoUseCase } from './use-cases/consultar-parametros-seguimiento.use-case';

export const SeguimientoApplicationProviders = [
  UnidadesConsumoService,
  ActualizarParametroSeguimientoUseCase,
  CalcularConsumoUseCase,
  CalcularIndicadoresClinicosUseCase,
  ConsultarFrecuenciaConsumoUseCase,
  ConsultarParametrosSeguimientoUseCase,
];
