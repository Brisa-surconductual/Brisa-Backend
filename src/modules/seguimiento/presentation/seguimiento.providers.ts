import { CierresController } from './cierres.controller';
import { HistoricoController } from './controllers/historico/historico.controller';
import { FrecuenciaConsumoController } from './frecuencia-consumo.controller';
import { ResumenSeguimientoController } from './resumen-seguimiento.controller';
import { LogrosController } from './logros.controller';
import { RachaController } from './racha.controller';

export const SeguimientoPresentationControllers = [
  FrecuenciaConsumoController,
  RachaController,
  LogrosController,
  CierresController,
  ResumenSeguimientoController,
  HistoricoController,
];
