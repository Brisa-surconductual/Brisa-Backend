import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { LineaBaseConsumoPort } from '../../application/ports/linea-base-consumo.port';

@Injectable()
export class PrismaLineaBaseConsumoAdapter implements LineaBaseConsumoPort {
  constructor(private readonly prisma: PrismaService) {}

  async obtenerFrecuencia(idUsuario: string): Promise<number | null> {
    const linea = await this.prisma.linea_base.findUnique({
      where: { id_usuario: idUsuario },
      select: { frecuencia_consumo: true },
    });
    return linea?.frecuencia_consumo ?? null;
  }
}
