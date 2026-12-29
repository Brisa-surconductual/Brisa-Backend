import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import type { ContextoTransaccional } from '../../../../shared/application/contracts/contexto-transaccional';
import type {
  ConsultaEstadoSos,
  EstadoSos,
} from '../../../../shared/application/contracts/estado-sos';
import { EstadoSosPort } from '../../application/ports/estado-sos.port';
import { fechaServidorBogota } from '../../application/support/fecha-servidor-bogota';

@Injectable()
export class PrismaEstadoSosAdapter extends EstadoSosPort {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  consultar(entrada: ConsultaEstadoSos): Promise<EstadoSos> {
    return this.leer(this.prisma, entrada);
  }

  consultarEnTransaccion(
    entrada: ConsultaEstadoSos,
    tx: ContextoTransaccional,
  ): Promise<EstadoSos> {
    return this.leer(tx as Prisma.TransactionClient, entrada);
  }

  async intentarExcluirActivacion(
    idUsuario: string,
    tx: ContextoTransaccional,
  ): Promise<boolean> {
    // Comparte el candado de activación de M03.
    const [gate] = await (tx as Prisma.TransactionClient).$queryRaw<
      { adquirido: boolean }[]
    >`SELECT pg_try_advisory_xact_lock(hashtextextended('chat.sos.entrega:' || ${idUsuario}::uuid::text, 0)) AS adquirido`;
    return gate.adquirido;
  }

  private async leer(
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
}
