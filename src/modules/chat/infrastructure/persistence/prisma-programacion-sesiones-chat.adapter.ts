import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  ProgramacionSesionesChatPort,
  type CierreSesionProgramada,
} from '../../application/ports/programacion-sesiones-chat.port';

@Injectable()
export class PrismaProgramacionSesionesChatAdapter implements ProgramacionSesionesChatPort {
  constructor(private readonly prisma: PrismaService) {}

  async unidadesConPublicacion(ids: string[]): Promise<string[]> {
    const filas = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM chat.fn_unidades_con_sesion_programada(${ids}::uuid[])`;
    return filas.map(({ id }) => id);
  }

  cierresRegulares(
    idUsuario: string,
    desde: Date,
    hasta: Date,
  ): Promise<CierreSesionProgramada[]> {
    return this.prisma.$queryRaw<CierreSesionProgramada[]>`
      SELECT id, unidad, inicio FROM chat.fn_cierres_regulares_programados(
        ${idUsuario}::uuid, ${desde}::timestamptz, ${hasta}::timestamptz)`;
  }
}
