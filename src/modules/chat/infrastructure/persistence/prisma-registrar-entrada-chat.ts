import type { Prisma } from '@prisma/client';

export async function registrarEntradaChat(
  tx: Prisma.TransactionClient,
  idUsuario: string,
  idSesion: string,
): Promise<void> {
  await tx.$executeRaw`
    SELECT seguimiento.fn_registrar_entrada_chat(${idUsuario}::uuid, ${idSesion}::uuid)`;
}
