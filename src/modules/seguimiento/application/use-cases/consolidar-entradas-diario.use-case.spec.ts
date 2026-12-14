import type { ConsolidacionDiarioTransaccion } from '../ports/consolidacion-diario.port';
import type { FuenteDiarioPort } from '../ports/fuentes-adherencia.port';
import { ConsolidarEntradasDiarioUseCase } from './consolidar-entradas-diario.use-case';

const ahora = new Date('2026-12-05T14:00:00.000Z');
const entrada = {
  id_entrada: 'entrada-1',
  estado_emocional: 'ANSIOSO',
  version_catalogo_estado: 1,
  nivel_deseo_consumo: 4 as number | null,
  deseo_no_seguro: false,
  fecha_hora_registro: '2026-12-05T13:42:00.000Z',
};
const pendiente = {
  id_entrada: 'entrada-1',
  id_usuario: 'usuario-1',
  intentos: 0,
};

describe('ConsolidarEntradasDiarioUseCase (RF-54)', () => {
  let tx: {
    tomarPendiente: jest.Mock;
    guardar: jest.Mock;
    deteccion: { evaluar: jest.Mock };
    recalculo: { encolar: jest.Mock };
    registrarBitacora: jest.Mock;
    quitarPendiente: jest.Mock;
  };
  let repositorio: {
    ejecutar: jest.Mock;
    listarPendientes: jest.Mock;
    registrarFallo: jest.Mock;
  };
  let fuente: { entradaParaConsolidar: jest.Mock };
  let caso: ConsolidarEntradasDiarioUseCase;

  beforeEach(() => {
    tx = {
      tomarPendiente: jest.fn().mockResolvedValue(true),
      guardar: jest.fn().mockResolvedValue('EXITOSA'),
      deteccion: { evaluar: jest.fn() },
      recalculo: { encolar: jest.fn() },
      registrarBitacora: jest.fn(),
      quitarPendiente: jest.fn(),
    };
    repositorio = {
      ejecutar: jest.fn(
        (op: (t: ConsolidacionDiarioTransaccion) => Promise<unknown>) => op(tx),
      ),
      listarPendientes: jest.fn().mockResolvedValue([pendiente]),
      registrarFallo: jest.fn(),
    };
    fuente = {
      entradaParaConsolidar: jest
        .fn()
        .mockResolvedValue({ estado: 'DISPONIBLE', entrada }),
    };
    caso = new ConsolidarEntradasDiarioUseCase(
      repositorio,
      fuente as unknown as FuenteDiarioPort,
    );
  });

  const resultado = (extra: object) => ({
    id_registro: 'entrada-1',
    id_entrada: 'entrada-1',
    id_usuario: 'usuario-1',
    timestamp: ahora.toISOString(),
    ...extra,
  });

  it('guarda la copia, evalúa la alerta, pide el recálculo y quita el pendiente', async () => {
    await expect(caso.execute(ahora)).resolves.toEqual([
      resultado({ resultado: 'EXITOSA' }),
    ]);

    expect(fuente.entradaParaConsolidar).toHaveBeenCalledWith(
      'usuario-1',
      'entrada-1',
    );
    expect(tx.guardar).toHaveBeenCalledWith('usuario-1', entrada);
    expect(tx.deteccion.evaluar).toHaveBeenCalledWith({
      idUsuario: 'usuario-1',
      origen: 'DIARIO',
      idRegistro: 'entrada-1',
      nivelOriginal: 4,
      fecha: new Date(entrada.fecha_hora_registro),
    });
    // Sin id de entrada: la cola no debe poder relacionarla con la persona.
    expect(tx.recalculo.encolar).toHaveBeenCalledWith(
      'usuario-1',
      'NUEVA_ENTRADA_DIARIO',
      null,
    );
    expect(tx.registrarBitacora).toHaveBeenCalledWith(
      resultado({ resultado: 'EXITOSA' }),
    );
    expect(tx.quitarPendiente).toHaveBeenCalledWith('entrada-1');
  });

  it('sin nivel de deseo no evalúa alerta, pero sí pide el recálculo', async () => {
    fuente.entradaParaConsolidar.mockResolvedValue({
      estado: 'DISPONIBLE',
      entrada: {
        ...entrada,
        nivel_deseo_consumo: null,
        deseo_no_seguro: true,
      },
    });

    await caso.execute(ahora);

    expect(tx.deteccion.evaluar).not.toHaveBeenCalled();
    expect(tx.recalculo.encolar).toHaveBeenCalled();
  });

  it('una entrada ya consolidada se omite sin repetir efectos', async () => {
    tx.guardar.mockResolvedValue('OMITIDA');

    await expect(caso.execute(ahora)).resolves.toEqual([
      resultado({ resultado: 'OMITIDA', motivo: 'YA_CONSOLIDADA' }),
    ]);

    expect(tx.deteccion.evaluar).not.toHaveBeenCalled();
    expect(tx.recalculo.encolar).not.toHaveBeenCalled();
    expect(tx.quitarPendiente).toHaveBeenCalledWith('entrada-1');
  });

  it.each([
    ['ACCESO_DENEGADO', 'SIN_CONSENTIMIENTO'],
    ['NO_DISPONIBLE', 'ENTRADA_NO_DISPONIBLE'],
  ])('%s: se omite, se registra y no se reintenta', async (estado, motivo) => {
    fuente.entradaParaConsolidar.mockResolvedValue({ estado });

    await expect(caso.execute(ahora)).resolves.toEqual([
      resultado({ resultado: 'OMITIDA', motivo }),
    ]);

    expect(tx.guardar).not.toHaveBeenCalled();
    expect(tx.registrarBitacora).toHaveBeenCalled();
    expect(tx.quitarPendiente).toHaveBeenCalledWith('entrada-1');
    expect(repositorio.registrarFallo).not.toHaveBeenCalled();
  });

  it('si el pendiente desapareció (supresión) no guarda nada', async () => {
    tx.tomarPendiente.mockResolvedValue(false);

    await expect(caso.execute(ahora)).resolves.toEqual([]);

    expect(tx.guardar).not.toHaveBeenCalled();
    expect(tx.registrarBitacora).not.toHaveBeenCalled();
  });

  it.each([
    [0, '2026-12-05T14:01:00.000Z', false],
    [1, '2026-12-05T14:02:00.000Z', false],
    [2, '2026-12-06T14:00:00.000Z', true],
    [3, '2026-12-06T14:00:00.000Z', false],
  ])(
    'con %i fallos previos reprograma para %s',
    async (intentos, proximo, agotado) => {
      repositorio.listarPendientes.mockResolvedValue([
        { ...pendiente, intentos },
      ]);
      fuente.entradaParaConsolidar.mockRejectedValue(
        new TypeError('dato privado en el mensaje'),
      );
      const fallida = resultado({ resultado: 'FALLIDA' });

      await expect(caso.execute(ahora)).resolves.toEqual([fallida]);

      expect(repositorio.registrarFallo).toHaveBeenCalledWith({
        idEntrada: 'entrada-1',
        error: 'TypeError',
        proximoIntento: new Date(proximo),
        // Al agotar los tres intentos queda en la bitácora, una sola vez.
        bitacora: agotado ? fallida : null,
      });
      expect(tx.quitarPendiente).not.toHaveBeenCalled();
    },
  );

  it('un fallo no detiene las demás entradas', async () => {
    repositorio.listarPendientes.mockResolvedValue([
      pendiente,
      { ...pendiente, id_entrada: 'entrada-2' },
    ]);
    fuente.entradaParaConsolidar
      .mockRejectedValueOnce(new Error('caída'))
      .mockResolvedValue({
        estado: 'DISPONIBLE',
        entrada: { ...entrada, id_entrada: 'entrada-2' },
      });
    repositorio.registrarFallo.mockRejectedValue(new Error('también falla'));

    const salida = await caso.execute(ahora);

    expect(salida.map((r) => [r.id_entrada, r.resultado])).toEqual([
      ['entrada-1', 'FALLIDA'],
      ['entrada-2', 'EXITOSA'],
    ]);
  });
});
