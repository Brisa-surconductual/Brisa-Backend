import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import type {
  ConsultaEstadoSos,
  EstadoSos,
} from '../../../../shared/application/contracts/estado-sos';
import { EstadoSosPort } from '../../application/ports/estado-sos.port';
import { fechaServidorBogota } from '../../application/support/fecha-servidor-bogota';

/** La misma lectura de M03 admite una conexión transaccional para la última comprobación de M07. */
export async function consultarEstadoSos(
  lector: Pick<Prisma.TransactionClient, '$queryRaw'>,
  entrada: ConsultaEstadoSos,
): Promise<EstadoSos> {
  const [fila] = await lector.$queryRaw<
    { en_curso: boolean; iniciada_en: Date | null }[]
  >`
    SELECT en_curso, iniciada_en FROM chat.fn_estado_sos_notificaciones(${entrada.id_usuario}::uuid)`;
  if (!fila) throw new Error('M03 no devolvió el estado SOS.');
  return {
    en_curso: fila.en_curso,
    iniciada_en: fila.iniciada_en
      ? fechaServidorBogota(fila.iniciada_en)
      : null,
  };
}

@Injectable()
export class PrismaEstadoSosAdapter extends EstadoSosPort {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  consultar(entrada: ConsultaEstadoSos): Promise<EstadoSos> {
    return consultarEstadoSos(this.prisma, entrada);
  }
}
