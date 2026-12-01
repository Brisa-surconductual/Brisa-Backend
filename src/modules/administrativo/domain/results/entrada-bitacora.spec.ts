import { actorBitacora } from './entrada-bitacora';

describe('actorBitacora (RF-123, actor visible)', () => {
  it.each(['ADMINISTRATIVO', 'COORDINADOR_PSI'])(
    '%s se identifica solo por su correo, sin seudónimo',
    (rol) => {
      expect(
        actorBitacora({
          rol,
          correo: 'equipo@usco.edu.co',
          codigo: 'P-1A2B3C4D',
        }),
      ).toEqual({ rol, correo_electronico: 'equipo@usco.edu.co' });
    },
  );

  it('el estudiante se identifica solo por su seudónimo, sin correo', () => {
    expect(
      actorBitacora({
        rol: 'ESTUDIANTE',
        correo: 'estudiante@usco.edu.co',
        codigo: 'P-1A2B3C4D',
      }),
    ).toEqual({ rol: 'ESTUDIANTE', codigo_participante: 'P-1A2B3C4D' });
  });

  it('un estudiante sin seudónimo queda con el código en null', () => {
    expect(
      actorBitacora({
        rol: 'ESTUDIANTE',
        correo: 'estudiante@usco.edu.co',
        codigo: null,
      }),
    ).toEqual({ rol: 'ESTUDIANTE', codigo_participante: null });
  });

  it('sin identidad o con un usuario que ya no existe no hay actor', () => {
    expect(actorBitacora({ rol: null, correo: null, codigo: null })).toBeNull();
  });

  it('un rol desconocido no se expone', () => {
    expect(
      actorBitacora({ rol: 'OTRO', correo: 'x@usco.edu.co', codigo: null }),
    ).toBeNull();
  });
});
