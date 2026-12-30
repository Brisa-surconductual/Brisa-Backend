import { MotorEnvioNotificacionUseCase } from './motor-envio-notificacion.use-case';
import { ProcesarEnviosPendientesUseCase } from './procesar-envios-pendientes.use-case';

const ELEMENTOS = Array.from({ length: 50 }, (_, i) => `id-${i}`);

/** Simula un proveedor lento y registra cuántas tareas coinciden en curso. */
function contador() {
  let enCurso = 0;
  const estado = { maximo: 0, atendidos: [] as string[] };
  return {
    estado,
    entrar(id: string) {
      estado.atendidos.push(id);
      estado.maximo = Math.max(estado.maximo, ++enCurso);
    },
    salir() {
      enCurso--;
    },
    esperar: () => new Promise<void>((resolve) => setTimeout(resolve, 5)),
  };
}

describe('Tope de envíos simultáneos por cola', () => {
  it('el motor procesa a lo sumo 10 usuarios a la vez y atiende a todos', async () => {
    const c = contador();
    const motor = {
      usuariosListos: jest.fn().mockResolvedValue(ELEMENTOS),
      reclamarUsuario: jest.fn((id: string) => {
        c.entrar(id);
        return Promise.resolve(true);
      }),
      siguiente: jest.fn(async () => {
        await c.esperar();
        return null;
      }),
      liberarUsuario: jest.fn(() => {
        c.salir();
        return Promise.resolve();
      }),
    };
    const caso = new MotorEnvioNotificacionUseCase(
      motor as never,
      ...(Array(9).fill({}) as [
        never,
        never,
        never,
        never,
        never,
        never,
        never,
        never,
        never,
      ]),
    );

    await caso.procesarPendientes();

    expect(c.estado.maximo).toBe(10);
    expect(c.estado.atendidos).toEqual(ELEMENTOS);
  });

  it('la cola técnica envía a lo sumo 10 a la vez y un fallo no frena a los demás', async () => {
    const c = contador();
    const envios = {
      expirarVencidos: jest.fn().mockResolvedValue(0),
      reclamarListos: jest.fn().mockResolvedValue(ELEMENTOS),
    };
    const enviar = {
      intentar: jest.fn(async (id: string) => {
        c.entrar(id);
        await c.esperar();
        c.salir();
        if (id === 'id-0') throw new Error('Fallo simulado');
      }),
    };
    const conciliar = { execute: jest.fn().mockResolvedValue(undefined) };
    const caso = new ProcesarEnviosPendientesUseCase(
      envios as never,
      enviar as never,
      conciliar as never,
    );

    await expect(caso.execute()).resolves.toBe(50);

    expect(c.estado.maximo).toBe(10);
    expect(c.estado.atendidos).toEqual(ELEMENTOS);
    expect(conciliar.execute).toHaveBeenCalled();
  });
});
