import type { ColaRecalculoRepository } from '../../application/ports/cola-recalculo.repository';
import type { ProcesarRecalculoUseCase } from '../../application/use-cases/procesar-recalculo.use-case';
import { RecalculoCron } from './recalculo.cron';

function preparar(pendientes: number) {
  const recuperarColgados = jest.fn().mockResolvedValue(0);
  const encolarCierresVencidos = jest.fn().mockResolvedValue(0);
  const procesarSiguiente = jest.fn(() => Promise.resolve(pendientes-- > 0));
  const purgarFinalizados = jest.fn().mockResolvedValue(0);
  const cron = new RecalculoCron(
    { procesarSiguiente } as unknown as ProcesarRecalculoUseCase,
    {
      recuperarColgados,
      encolarCierresVencidos,
      purgarFinalizados,
    } as unknown as ColaRecalculoRepository,
  );
  return {
    cron,
    procesarSiguiente,
    recuperarColgados,
    encolarCierresVencidos,
    purgarFinalizados,
  };
}

describe('RecalculoCron', () => {
  it('recupera los trabajos colgados y procesa hasta vaciar la cola', async () => {
    const p = preparar(3);
    await p.cron.ejecutar();

    expect(p.recuperarColgados).toHaveBeenCalledWith(60_000, 5);
    expect(p.procesarSiguiente).toHaveBeenCalledTimes(4);
  });

  it('no se solapa consigo mismo', async () => {
    const p = preparar(1);
    await Promise.all([p.cron.ejecutar(), p.cron.ejecutar()]);

    expect(p.recuperarColgados).toHaveBeenCalledTimes(1);
  });

  it('un fallo de la base no detiene las ejecuciones siguientes', async () => {
    const p = preparar(0);
    p.recuperarColgados.mockRejectedValueOnce(new Error('sin conexión'));
    await p.cron.ejecutar();
    await p.cron.ejecutar();

    expect(p.procesarSiguiente).toHaveBeenCalledTimes(1);
  });

  it('cada minuto encola los cierres de unidad vencidos', async () => {
    const p = preparar(0);
    await p.cron.revisarCierres();

    expect(p.encolarCierresVencidos).toHaveBeenCalledTimes(1);
    expect(p.purgarFinalizados).toHaveBeenCalledTimes(1);
  });
});
