import type { Request } from 'express';
import { contextoAuditoria } from './contexto-auditoria';

const peticion = (extra: object) =>
  ({ ip: '127.0.0.1', socket: {}, ...extra }) as unknown as Request;

describe('contextoAuditoria (RF-123)', () => {
  it('lleva la modalidad con la que el guard autorizó la consulta (R9)', () => {
    expect(
      contextoAuditoria(peticion({ modalidadAcceso: 'ABIERTA' })),
    ).toMatchObject({ modalidadAcceso: 'ABIERTA' });
  });

  it('no la agrega en las rutas sin permiso individual', () => {
    expect(contextoAuditoria(peticion({}))).not.toHaveProperty(
      'modalidadAcceso',
    );
  });
});
