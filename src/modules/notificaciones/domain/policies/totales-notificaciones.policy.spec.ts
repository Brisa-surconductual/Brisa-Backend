import { ESTADOS_ENTREGA } from '../enums/estado-entrega.enum';
import { totalizarNotificaciones } from './totales-notificaciones.policy';

const cero = Object.fromEntries(ESTADOS_ENTREGA.map((estado) => [estado, 0]));

describe('RF-165: totales de envíos', () => {
  it('un periodo sin registros queda en cero con los siete estados', () => {
    expect(totalizarNotificaciones([])).toEqual({
      total: 0,
      por_estado: cero,
      por_causa: {},
      por_tipo: {},
    });
  });

  it('suma por estado, causa y tipo, y el total coincide con los estados', () => {
    const totales = totalizarNotificaciones([
      {
        estado: 'ENTREGADA',
        causa: 'FRANJA_HORARIA',
        tipo: 'RECORDATORIO_USO',
        cantidad: 4,
      },
      {
        estado: 'NO_ENVIADA',
        causa: 'LIMITE_DIARIO',
        tipo: 'RECORDATORIO_USO',
        cantidad: 3,
      },
      {
        estado: 'PENDIENTE',
        causa: 'FRANJA_HORARIA',
        tipo: 'NUEVO_ESTUDIANTE',
        cantidad: 2,
      },
      {
        estado: 'CANCELADA',
        causa: 'LIMITE_DIARIO',
        tipo: 'MOTIVACIONAL',
        cantidad: 1,
      },
      {
        estado: 'GENERADA',
        causa: null,
        tipo: 'MOTIVACIONAL',
        cantidad: 1,
      },
    ]);

    expect(totales).toEqual({
      total: 11,
      por_estado: {
        ...cero,
        ENTREGADA: 4,
        NO_ENVIADA: 3,
        PENDIENTE: 2,
        CANCELADA: 1,
        GENERADA: 1,
      },
      // La causa de una entregada no cuenta.
      por_causa: { LIMITE_DIARIO: 4, FRANJA_HORARIA: 2 },
      por_tipo: {
        RECORDATORIO_USO: 7,
        NUEVO_ESTUDIANTE: 2,
        MOTIVACIONAL: 2,
      },
    });
    expect(Object.values(totales.por_estado).reduce((a, b) => a + b)).toBe(
      totales.total,
    );
  });
});
