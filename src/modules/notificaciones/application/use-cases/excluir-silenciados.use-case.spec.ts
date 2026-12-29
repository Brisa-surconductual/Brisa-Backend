import { ExcluirSilenciadosUseCase } from './excluir-silenciados.use-case';

function crearCaso(silenciados: string[]) {
  const silencio = {
    marcar: jest.fn(),
    cancelarPendientes: jest.fn(),
    silenciados: jest.fn().mockResolvedValue(new Set(silenciados)),
  };
  return { silencio, caso: new ExcluirSilenciadosUseCase(silencio) };
}

describe('ExcluirSilenciadosUseCase (RF-171)', () => {
  it('excluye a los silenciados y conserva el orden', async () => {
    const { caso, silencio } = crearCaso(['b']);
    await expect(caso.execute(['a', 'b', 'c'])).resolves.toEqual(['a', 'c']);
    expect(silencio.silenciados).toHaveBeenCalledWith(['a', 'b', 'c']);
  });

  it('excluye un id recibido en mayúscula y devuelve los demás sin alterarlos', async () => {
    const { caso } = crearCaso(['abc-1']);
    await expect(caso.execute(['ABC-1', 'DEF-2'])).resolves.toEqual(['DEF-2']);
  });
});
