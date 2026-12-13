import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { VistaCohortePort } from '../../application/ports/vista-cohorte.port';

@Injectable()
export class ActualizarVistaCohorteCron {
  private readonly logger = new Logger(ActualizarVistaCohorteCron.name);

  constructor(private readonly vista: VistaCohortePort) {}

  @Cron(process.env.SEGUIMIENTO_CRON_VISTA_COHORTE ?? '15 0 * * *', {
    name: 'seguimiento-vista-cohorte-rf78',
    timeZone: 'America/Bogota',
    waitForCompletion: true,
  })
  async ejecutar(): Promise<void> {
    try {
      await this.vista.actualizarProgramada();
    } catch (cause) {
      this.logger.error(
        'No se pudo publicar la vista de cohorte de Seguimiento.',
        cause instanceof Error ? cause.name : undefined,
      );
    }
  }
}
