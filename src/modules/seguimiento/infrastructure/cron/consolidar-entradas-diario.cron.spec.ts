import { Logger } from '@nestjs/common';
import type { ConsolidarEntradasDiarioUseCase } from '../../application/use-cases/consolidar-entradas-diario.use-case';
import { ConsolidarEntradasDiarioCron } from './consolidar-entradas-diario.cron';

describe('ConsolidarEntradasDiarioCron (RF-54)', () => {
  it('atiende los pendientes y un fallo del sondeo no se propaga', async () => {
    const execute = jest.fn().mockRejectedValue(new Error('sin base'));
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const cron = new ConsolidarEntradasDiarioCron({
      execute,
    } as unknown as ConsolidarEntradasDiarioUseCase);

    await expect(cron.ejecutar()).resolves.toBeUndefined();

    expect(execute).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
