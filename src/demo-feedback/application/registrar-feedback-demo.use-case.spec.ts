import { RegistrarFeedbackDemoUseCase } from './registrar-feedback-demo.use-case';

describe('RegistrarFeedbackDemoUseCase', () => {
  const registrado = { id_feedback: 'id', fecha_creacion: new Date() };
  const guardar = jest.fn().mockResolvedValue(registrado);
  const useCase = new RegistrarFeedbackDemoUseCase({
    guardar,
  });

  beforeEach(() => guardar.mockClear());

  it('guarda el reporte y devuelve id y fecha', async () => {
    await expect(
      useCase.execute({
        modulo: 'Chat',
        ruta: '/app/estudiante/chat',
        satisfaccion: 8,
        accion: 'Responder nodos',
        comentario: 'Claro',
      }),
    ).resolves.toBe(registrado);
    expect(guardar).toHaveBeenCalledWith({
      modulo: 'Chat',
      ruta: '/app/estudiante/chat',
      satisfaccion: 8,
      accion: 'Responder nodos',
      comentario: 'Claro',
    });
  });

  it('normaliza acción o comentario vacíos a null', async () => {
    await useCase.execute({
      modulo: 'Chat',
      ruta: '/x',
      satisfaccion: 3,
      accion: '',
      comentario: 'Solo texto',
    });
    expect(guardar).toHaveBeenCalledWith(
      expect.objectContaining({ accion: null, comentario: 'Solo texto' }),
    );
  });
});
