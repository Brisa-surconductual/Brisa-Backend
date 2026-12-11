import { EntradasDiarioController } from './controllers/entradas-diario.controller';
import { RegistroDiarioController } from './controllers/registro-diario.controller';
import { SugerenciasDiarioController } from './controllers/sugerencias-diario.controller';
import { DiarioSeguimientoController } from './diario-seguimiento.controller';

export const DiarioPresentationProviders = [
  EntradasDiarioController,
  RegistroDiarioController,
  SugerenciasDiarioController,
  DiarioSeguimientoController,
];
