import { isUUID } from 'class-validator';
import { idEventoRegistro } from './id-evento-registro';

describe('Identificador del evento RF-06', () => {
  it('es un UUID estable por usuario y distinto del identificador de la cuenta', () => {
    const usuario = '28b0f3f1-aa44-423e-a655-6bc5947c23d1';
    const id = idEventoRegistro(usuario);
    expect(isUUID(id, '5')).toBe(true);
    expect(id).not.toBe(usuario);
    expect(idEventoRegistro(usuario.toUpperCase())).toBe(id);
    expect(idEventoRegistro(usuario)).toBe(id);
    expect(idEventoRegistro('4f872c21-a0fd-4fbe-b356-cace4486b194')).not.toBe(
      id,
    );
  });
});
