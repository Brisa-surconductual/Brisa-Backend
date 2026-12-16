import { setTimeout as esperar } from 'node:timers/promises';
import type { PerfilClinicoVigentePort } from '../../../chat/application/ports/perfil-clinico-vigente.port';
import type { VariablesEtiquetadasPort } from '../../../chat/application/ports/variables-etiquetadas.port';
import { ModalidadConversacional } from '../../../chat/domain/enums/modalidad-conversacional-enum';
import { EstadoEtiquetado } from '../../../chat/domain/enums/tipo-valor-variable.enum';
import type {
  ConsolidacionChatPort,
  ConsolidacionChatTransaccion,
} from '../ports/consolidacion-chat.port';
import { ConsolidarSesionChatUseCase } from './consolidar-sesion-chat.use-case';

jest.mock('node:timers/promises', () => ({
  setTimeout: jest.fn().mockResolvedValue(undefined),
}));

describe('ConsolidarSesionChatUseCase', () => {
  const identidad = { id_sesion: 'sesion', id_usuario: 'usuario' };
  const timestamp = '2026-12-05T20:10:00.000Z';
  const cierre = {
    ...identidad,
    origen: 'CIERRE_SESION' as const,
    id_evento: 'evento',
    timestamp,
  };
  const abandono = {
    ...identidad,
    origen: 'ABANDONO' as const,
    anterior_a: timestamp,
  };
  const variable = {
    id_interaccion: 'interaccion',
    indice_elemento: 0,
    codigo: 'NIVEL_CRAVING',
    valor: 8,
    timestamp_interaccion: new Date('2026-12-03T20:00:00Z'),
    fecha_creacion_origen: new Date('2026-12-05T19:00:00Z'),
    estado_etiquetado: EstadoEtiquetado.PENDIENTE_PERFIL,
  };
  const sesion = {
    ...identidad,
    modalidad: ModalidadConversacional.GRUPAL,
    tipo_dependencia: null,
    tipo_craving: null,
    fecha_inicio: new Date('2026-12-03T19:00:00Z'),
    fecha_ultima_interaccion: new Date('2026-12-04T20:00:00Z'),
    fecha_fin_sos: null,
    estado: 'COMPLETADA',
    id_unidad_flujo: null,
    dia_nodo_actual: null,
    variables: [variable],
  };
  const resultado = {
    ...identidad,
    tipo_sesion: 'REGULAR',
    estado_cierre: 'COMPLETADA',
    resultado: 'EXITOSA',
    variables_nuevas: 1,
    timestamp,
  };
  const obtenerParaConsolidacion = jest.fn();
  const obtenerAperturaNodo = jest.fn();
  const dejarPendiente = jest.fn();
  const guardar = jest.fn();
  const evaluar = jest.fn();
  const encolar = jest.fn();
  const registrarBitacora = jest.fn();
  const quitarPendiente = jest.fn();
  const ejecutar = jest.fn(
    (op: (tx: ConsolidacionChatTransaccion) => Promise<unknown>) =>
      op({
        guardar,
        deteccion: { evaluar },
        recalculo: { encolar },
        registrarBitacora,
        quitarPendiente,
      }),
  );
  const caso = new ConsolidarSesionChatUseCase(
    {
      obtenerParaConsolidacion,
      obtenerAperturaNodo,
    } as unknown as VariablesEtiquetadasPort,
    {} as PerfilClinicoVigentePort,
    { ejecutar, dejarPendiente } as unknown as ConsolidacionChatPort,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    obtenerParaConsolidacion.mockResolvedValue(sesion);
    obtenerAperturaNodo.mockResolvedValue(null);
    guardar.mockResolvedValue({ resultado });
  });

  it('entrega el craving con fecha corregida y notifica RF-56 dentro de la transacción', async () => {
    obtenerParaConsolidacion.mockResolvedValue({
      ...sesion,
      variables: [
        { ...variable, valor: 7 },
        variable,
        { ...variable, valor: 5 },
      ],
    });
    const cierreConVariablesPrevias = { ...resultado, variables_nuevas: 0 };
    guardar.mockResolvedValue({ resultado: cierreConVariablesPrevias });
    await expect(caso.execute(cierre)).resolves.toEqual(
      cierreConVariablesPrevias,
    );
    expect(evaluar).toHaveBeenCalledTimes(1);
    expect(evaluar).toHaveBeenCalledWith({
      idUsuario: 'usuario',
      idRegistro: 'sesion',
      origen: 'CHAT',
      nivelOriginal: 8,
      fecha: variable.fecha_creacion_origen,
    });
    expect(encolar).toHaveBeenCalledWith(
      'usuario',
      'NUEVA_SESION_CHAT',
      'sesion',
    );
    expect(registrarBitacora).toHaveBeenCalledWith(
      cierre,
      cierreConVariablesPrevias,
    );
  });

  it('consolida una respuesta intermedia y encola RF-56 mientras el episodio todavía no se puede fijar', async () => {
    obtenerParaConsolidacion.mockResolvedValue({ ...sesion, estado: 'ACTIVA' });
    await caso.execute({
      ...identidad,
      id_evento: 'respuesta',
      origen: 'RESPUESTA',
    });
    expect(guardar).toHaveBeenCalled();
    expect(encolar).toHaveBeenCalledWith(
      'usuario',
      'NUEVA_SESION_CHAT',
      'sesion',
    );
    expect(evaluar).not.toHaveBeenCalled();
  });

  it('reconoce el reenvío sin repetir detección, recálculo ni bitácora exitosa', async () => {
    guardar.mockResolvedValue({
      resultado: { ...resultado, resultado: 'SIN_CAMBIOS' },
    });
    await expect(caso.execute(cierre)).resolves.toMatchObject({
      resultado: 'SIN_CAMBIOS',
    });
    expect(evaluar).not.toHaveBeenCalled();
    expect(encolar).not.toHaveBeenCalled();
    expect(registrarBitacora).not.toHaveBeenCalled();
  });

  it('descarta una sesión ACTIVA si su nodo sigue en espera o acaba de habilitarse', async () => {
    obtenerParaConsolidacion.mockResolvedValue({ ...sesion, estado: 'ACTIVA' });
    obtenerAperturaNodo.mockResolvedValue(new Date('2026-12-05T20:11:00Z'));
    await expect(caso.execute(abandono)).resolves.toBeNull();
    expect(guardar).not.toHaveBeenCalled();
  });

  it('entrega SOS sin nivel para que RF-63 aplique su configuración', async () => {
    obtenerParaConsolidacion.mockResolvedValue({
      ...sesion,
      modalidad: 'SOS',
      fecha_fin_sos: new Date(timestamp),
      variables: [],
    });
    guardar.mockResolvedValue({
      resultado: { ...resultado, tipo_sesion: 'SOS', variables_nuevas: 0 },
    });
    await caso.execute({
      ...identidad,
      origen: 'SOS',
      timestamp,
      id_evento: 'evento-sos',
      nivel_craving_reportado: null,
    });
    expect(evaluar).toHaveBeenCalledWith(
      expect.objectContaining({ origen: 'SOS', nivelOriginal: null }),
    );
    expect(encolar).toHaveBeenCalledWith('usuario', 'SOS_ACTIVADO', 'sesion');
  });

  it('usa el valor reportado en el evento SOS y registra un solo episodio', async () => {
    obtenerParaConsolidacion.mockResolvedValue({
      ...sesion,
      modalidad: 'SOS',
      fecha_fin_sos: new Date(timestamp),
      variables: [variable, { ...variable, valor: 6 }],
    });
    await caso.execute({
      ...identidad,
      origen: 'SOS',
      timestamp,
      id_evento: 'evento-sos',
      nivel_craving_reportado: 7,
    });
    expect(evaluar).toHaveBeenCalledTimes(1);
    expect(evaluar).toHaveBeenCalledWith(
      expect.objectContaining({ origen: 'SOS', nivelOriginal: 7 }),
    );
  });

  it('realiza hasta tres reintentos y conserva un pendiente si se agotan', async () => {
    guardar.mockRejectedValue(new Error('Fallo de PostgreSQL'));
    await expect(caso.execute(cierre)).resolves.toMatchObject({
      resultado: 'FALLIDA',
      variables_nuevas: 0,
    });
    expect(guardar).toHaveBeenCalledTimes(4);
    expect(jest.mocked(esperar).mock.calls.map(([ms]) => ms)).toEqual([
      250, 500, 1000,
    ]);
    expect(dejarPendiente).toHaveBeenCalledWith(
      cierre,
      expect.objectContaining({ resultado: 'FALLIDA' }),
    );
    expect(encolar).not.toHaveBeenCalled();
  });
});
