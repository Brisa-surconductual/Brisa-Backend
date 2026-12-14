import { Logger } from '@nestjs/common';
import type { ProcesoProgramadoRepository } from '../../application/ports/proceso-programado.repository';
import type { EjecutarProcesoDiarioUseCase } from '../../application/use-cases/ejecutar-proceso-diario.use-case';
import { ProcesoDiarioCron } from './proceso-diario.cron';

function preparar(completada: boolean, interrumpida = false) {
  const execute = jest.fn().mockResolvedValue(undefined);
  const completadaEn = jest.fn().mockResolvedValue(completada);
  const interrumpidaEn = jest.fn().mockResolvedValue(interrumpida);
  const cron = new ProcesoDiarioCron(
    { execute } as unknown as EjecutarProcesoDiarioUseCase,
    {
      completadaEn,
      interrumpidaEn,
    } as unknown as ProcesoProgramadoRepository,
  );
  return { cron, execute, completadaEn };
}

describe('ProcesoDiarioCron (RF-75)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('al arrancar recupera la ejecución que no ocurrió hoy en Colombia', async () => {
    const p = preparar(false);
    // 23:00 del 14 de diciembre en Colombia.
    await p.cron.recuperar(new Date('2026-12-15T04:00:00.000Z'));

    expect(p.completadaEn).toHaveBeenCalledWith('2026-12-14');
    expect(p.execute).toHaveBeenCalledTimes(1);
  });

  it('al arrancar no repite una ejecución ya completada', async () => {
    const p = preparar(true);
    await p.cron.recuperar();

    expect(p.execute).not.toHaveBeenCalled();
  });

  it('reanuda la ejecución de hoy que quedó interrumpida', async () => {
    const p = preparar(false, true);
    await p.cron.reanudar();

    expect(p.execute).toHaveBeenCalledTimes(1);
  });

  it('sin una ejecución interrumpida no se adelanta a la hora programada', async () => {
    const p = preparar(false, false);
    await p.cron.reanudar();

    expect(p.execute).not.toHaveBeenCalled();
  });

  it('un fallo de la base no se propaga', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const p = preparar(false);
    p.execute.mockRejectedValue(new Error('sin base'));

    await expect(p.cron.ejecutar()).resolves.toBeUndefined();
    await expect(p.cron.recuperar()).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
  });
});
