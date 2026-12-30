import { ejecutarConTope } from './ejecutar-con-tope';

/** Tareas que terminan solo cuando la prueba lo decide. */
function controladas() {
  const iniciadas: number[] = [];
  const pendientes = new Map<number, (fallar?: boolean) => void>();
  const tarea = (n: number) => {
    iniciadas.push(n);
    return new Promise<number>((resolve, reject) =>
      pendientes.set(n, (fallar) =>
        fallar ? reject(new Error(`falla ${n}`)) : resolve(n * 10),
      ),
    );
  };
  const terminar = async (n: number, fallar = false) => {
    pendientes.get(n)!(fallar);
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { tarea, terminar, iniciadas };
}

describe('ejecutarConTope', () => {
  it('cada puesto toma el siguiente elemento al quedar libre, sin esperar a la tanda', async () => {
    const c = controladas();
    const todo = ejecutarConTope([1, 2, 3, 4], 2, c.tarea);
    expect(c.iniciadas).toEqual([1, 2]);
    await c.terminar(2);
    expect(c.iniciadas).toEqual([1, 2, 3]);
    await c.terminar(3);
    expect(c.iniciadas).toEqual([1, 2, 3, 4]);
    await c.terminar(4);
    await c.terminar(1);
    await expect(todo).resolves.toEqual(
      [10, 20, 30, 40].map((value) => ({ status: 'fulfilled', value })),
    );
  });

  it('un fallo no frena a los demás y se informa en su posición', async () => {
    const c = controladas();
    const todo = ejecutarConTope([1, 2, 3], 1, c.tarea);
    await c.terminar(1, true);
    await c.terminar(2);
    await c.terminar(3);
    const resultados = await todo;
    expect(resultados.map((r) => r.status)).toEqual([
      'rejected',
      'fulfilled',
      'fulfilled',
    ]);
    expect(c.iniciadas).toEqual([1, 2, 3]);
  });

  it('admite una lista vacía', async () => {
    await expect(ejecutarConTope([], 10, jest.fn())).resolves.toEqual([]);
  });
});
