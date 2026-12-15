import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  SenalesRachaPort,
  type SenalRachaPendiente,
} from '../../application/ports/senales-racha.port';

@Injectable()
export class PrismaSenalesRachaRepository implements SenalesRachaPort {
  constructor(private readonly prisma: PrismaService) {}

  async listarPendientes(): Promise<SenalRachaPendiente[]> {
    const filas = await this.prisma.$queryRaw<
      (Omit<SenalRachaPendiente, 'timestamp_registro'> & {
        timestamp_registro: Date;
      })[]
    >`
      SELECT id_senal::text AS id_senal, id_usuario::text AS id_usuario,
        fecha_dia_ausencia::text AS fecha_dia_ausencia, racha_en_pausa,
        fecha_creacion AS timestamp_registro
      FROM seguimiento.senales_racha WHERE consumida_en IS NULL
      ORDER BY fecha_creacion, fecha_dia_ausencia, id_senal`;
    return filas.map((f) => ({
      ...f,
      timestamp_registro: f.timestamp_registro.toISOString(),
    }));
  }
}
