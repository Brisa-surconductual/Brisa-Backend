import type { Prisma } from '@prisma/client';
import type {
  DeteccionCravingPort,
  SenalCraving,
} from '../../application/ports/deteccion-craving.port';
import type {
  FuenteRecalculo,
  RecalculoPort,
} from '../../application/ports/recalculo.port';
import { configuracionRecalculo } from '../../application/services/configuracion-recalculo';

/** RF-63 y RF-56 dentro de la transacción de quien consolida. */
export class PrismaEfectosSeguimiento
  implements DeteccionCravingPort, RecalculoPort
{
  constructor(protected readonly tx: Prisma.TransactionClient) {}

  async evaluar(senal: SenalCraving): Promise<void> {
    const [episodio] = await this.tx.$queryRaw<
      { r_id_alerta: string | null }[]
    >`
      SELECT * FROM seguimiento.fn_registrar_episodio_craving(
        ${senal.idUsuario}::uuid, ${senal.origen}::seguimiento.origen_episodio_enum,
        ${senal.idRegistro}::uuid, ${senal.nivelOriginal}::numeric, ${senal.fecha}::timestamptz
      )`;
    if (!episodio) throw new Error('RF-63 no confirmó la evaluación.');
  }

  async encolar(
    idUsuario: string,
    fuente: FuenteRecalculo,
    idRegistro: string | null,
  ): Promise<void> {
    const ventana = configuracionRecalculo().ventanaMs / 1000;
    await this.tx.$queryRaw`
      SELECT r_id_trabajo FROM seguimiento.fn_encolar_recalculo(
        ${idUsuario}::uuid, ${fuente}::seguimiento.fuente_evento_enum, ${idRegistro}::uuid,
        make_interval(secs => ${ventana}::float8)
      )`;
  }
}
