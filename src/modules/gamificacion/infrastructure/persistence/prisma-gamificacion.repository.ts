import { Logger } from '@nestjs/common';
import { ExcepcionDominio } from '../../../../shared/domain/exceptions';
import { GamificacionNoDisponibleException } from '../../domain/repositories/gamificacion-no-disponible.exception';

/**
 * Base de los repositorios de M-06: los fallos técnicos pasan al modo
 * degradado (503) del módulo; las reglas de dominio se relanzan.
 */
export abstract class PrismaGamificacionRepository {
  private readonly logger = new Logger(this.constructor.name);

  protected async degradable<T>(consulta: () => Promise<T>): Promise<T> {
    try {
      return await consulta();
    } catch (error: unknown) {
      if (error instanceof ExcepcionDominio) throw error;
      // Sin el mensaje: el de Prisma puede incluir datos del estudiante.
      const { name, code } = (error ?? {}) as { name?: string; code?: string };
      this.logger.error(
        `Fallo de persistencia en M-06: ${[name, code].filter(Boolean).join(' ')}.`,
      );
      throw new GamificacionNoDisponibleException({ cause: error });
    }
  }
}
