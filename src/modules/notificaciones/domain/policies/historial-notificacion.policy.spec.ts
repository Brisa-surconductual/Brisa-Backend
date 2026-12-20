import type { NuevaNotificacionHistorial } from '../entities/notificacion-historial.entity';
import {
  validarCausa,
  validarNuevaNotificacion,
  validarTransicion,
} from './historial-notificacion.policy';

const estudiante: NuevaNotificacionHistorial = {
  idNotificacion: '7a1d8f4e-2b0c-4c8e-9a43-0d6f5b1e2c01',
  idUsuario: '3d60816b-945b-4f85-91d3-5bfa1656e111',
  rolDestinatario: 'ESTUDIANTE',
  tipoMensaje: 'RECORDATORIO_USO',
  idMensaje: null,
  texto: 'Tu diario te espera.',
  evento: 'INACTIVIDAD_DIARIA',
  idEvento: '2026-12-14',
  destino: 'DIARIO',
  estadoEntrega: 'GENERADA',
  causa: null,
};
const equipo: NuevaNotificacionHistorial = {
  ...estudiante,
  rolDestinatario: 'COORDINADOR_PSI',
  tipoMensaje: 'NUEVO_ESTUDIANTE',
  evento: 'REGISTRO_COMPLETADO',
  idEvento: '0b6c3a52-6a4b-4e49-8a0b-6f2a3f0c9d10',
  destino: null,
};

const codigo = (f: () => void) => {
  try {
    f();
  } catch (e) {
    return (e as { codigo?: string }).codigo;
  }
  return undefined;
};

describe('historial de notificaciones (RF-95): validación', () => {
  it('acepta un aviso a un estudiante y uno al equipo', () => {
    expect(() => validarNuevaNotificacion(estudiante)).not.toThrow();
    expect(() => validarNuevaNotificacion(equipo)).not.toThrow();
    expect(() =>
      validarNuevaNotificacion({
        ...equipo,
        rolDestinatario: 'ADMINISTRATIVO',
      }),
    ).not.toThrow();
  });

  it('RF-172: acepta el destino PARTICIPANTES en el aviso al equipo', () => {
    expect(() =>
      validarNuevaNotificacion({ ...equipo, destino: 'PARTICIPANTES' }),
    ).not.toThrow();
  });

  it('NUEVO_ESTUDIANTE solo con REGISTRO_COMPLETADO', () => {
    expect(
      codigo(() =>
        validarNuevaNotificacion({ ...equipo, evento: 'INACTIVIDAD_DIARIA' }),
      ),
    ).toBe('HISTORIAL_DATOS_INVALIDOS');
    expect(
      codigo(() =>
        validarNuevaNotificacion({ ...equipo, tipoMensaje: 'MOTIVACIONAL' }),
      ),
    ).toBe('HISTORIAL_DATOS_INVALIDOS');
  });

  it('el rol debe corresponder al destinatario del evento', () => {
    expect(
      codigo(() =>
        validarNuevaNotificacion({ ...equipo, rolDestinatario: 'ESTUDIANTE' }),
      ),
    ).toBe('HISTORIAL_DATOS_INVALIDOS');
    expect(
      codigo(() =>
        validarNuevaNotificacion({
          ...estudiante,
          rolDestinatario: 'ADMINISTRATIVO',
        }),
      ),
    ).toBe('HISTORIAL_DATOS_INVALIDOS');
  });

  it('rechaza texto vacío, id_evento vacío o demasiado largo y evento desconocido', () => {
    expect(
      codigo(() => validarNuevaNotificacion({ ...estudiante, texto: '  ' })),
    ).toBe('HISTORIAL_DATOS_INVALIDOS');
    expect(
      codigo(() => validarNuevaNotificacion({ ...estudiante, idEvento: ' ' })),
    ).toBe('HISTORIAL_DATOS_INVALIDOS');
    expect(
      codigo(() =>
        validarNuevaNotificacion({ ...estudiante, idEvento: 'x'.repeat(65) }),
      ),
    ).toBe('HISTORIAL_DATOS_INVALIDOS');
    expect(
      codigo(() =>
        validarNuevaNotificacion({
          ...estudiante,
          evento: 'OTRO' as never,
        }),
      ),
    ).toBe('HISTORIAL_DATOS_INVALIDOS');
  });

  it('solo nace GENERADA, PENDIENTE o NO_ENVIADA (esta con su causa)', () => {
    expect(() =>
      validarNuevaNotificacion({ ...estudiante, estadoEntrega: 'PENDIENTE' }),
    ).not.toThrow();
    expect(
      codigo(() =>
        validarNuevaNotificacion({ ...estudiante, estadoEntrega: 'ENTREGADA' }),
      ),
    ).toBe('HISTORIAL_DATOS_INVALIDOS');
    expect(
      codigo(() =>
        validarNuevaNotificacion({
          ...estudiante,
          estadoEntrega: 'NO_ENVIADA',
        }),
      ),
    ).toBe('HISTORIAL_DATOS_INVALIDOS');
    expect(() =>
      validarNuevaNotificacion({
        ...estudiante,
        estadoEntrega: 'NO_ENVIADA',
        causa: 'OPT_OUT_ACTIVO',
      }),
    ).not.toThrow();
  });
});

describe('historial de notificaciones (RF-95): causa y transiciones', () => {
  it('la causa es obligatoria al no entregar y tiene formato', () => {
    for (const estado of [
      'FALLIDA',
      'EXPIRADA',
      'NO_ENVIADA',
      'CANCELADA',
    ] as const)
      expect(codigo(() => validarCausa(estado, null))).toBe(
        'HISTORIAL_DATOS_INVALIDOS',
      );
    expect(() => validarCausa('ENTREGADA', null)).not.toThrow();
    expect(codigo(() => validarCausa('FALLIDA', 'mala causa'))).toBe(
      'HISTORIAL_DATOS_INVALIDOS',
    );
    expect(() => validarCausa('FALLIDA', 'GRADUACION_SIMBOLICA')).not.toThrow();
  });

  it('permite solo las transiciones programadas', () => {
    const validas: [string, string][] = [
      ['GENERADA', 'PENDIENTE'],
      ['GENERADA', 'NO_ENVIADA'],
      ['GENERADA', 'CANCELADA'],
      ['PENDIENTE', 'ENTREGADA'],
      ['PENDIENTE', 'FALLIDA'],
      ['PENDIENTE', 'EXPIRADA'],
      ['PENDIENTE', 'CANCELADA'],
    ];
    for (const [d, h] of validas)
      expect(() => validarTransicion(d as never, h as never)).not.toThrow();
  });

  it('los estados finales no cambian y no se retrocede', () => {
    const invalidas: [string, string][] = [
      ['GENERADA', 'ENTREGADA'],
      ['PENDIENTE', 'GENERADA'],
      ['ENTREGADA', 'FALLIDA'],
      ['FALLIDA', 'PENDIENTE'],
      ['EXPIRADA', 'ENTREGADA'],
      ['NO_ENVIADA', 'PENDIENTE'],
      ['CANCELADA', 'GENERADA'],
    ];
    for (const [d, h] of invalidas)
      expect(codigo(() => validarTransicion(d as never, h as never))).toBe(
        'HISTORIAL_TRANSICION_INVALIDA',
      );
  });
});
