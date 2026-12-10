import { RegistroErroresConversacionalesRepository } from '../../../domain/repositories/registro-errores-conversacionales.repository';
export const registroErroresConversacionalesPrueba = {
  provide: RegistroErroresConversacionalesRepository,
  useValue: { registrarBackend: () => Promise.resolve() },
};
