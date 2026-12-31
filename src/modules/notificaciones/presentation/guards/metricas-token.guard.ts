import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

const resumen = (valor: string) => createHash('sha256').update(valor).digest();

/**
 * Credencial del recolector de métricas. Sin NOTIFICACIONES_METRICAS_TOKEN la
 * ruta no existe. Se lee en cada petición porque `config/.env` se carga después
 * de importar los módulos.
 */
@Injectable()
export class MetricasTokenGuard implements CanActivate {
  canActivate(contexto: ExecutionContext): boolean {
    const esperado = process.env.NOTIFICACIONES_METRICAS_TOKEN?.trim();
    if (!esperado) throw new NotFoundException();
    const encabezado =
      contexto.switchToHttp().getRequest<Request>().headers.authorization ?? '';
    const recibido = /^Bearer\s+(\S+)$/i.exec(encabezado)?.[1];
    // Se comparan resúmenes: igual longitud y tiempo constante.
    if (!recibido || !timingSafeEqual(resumen(recibido), resumen(esperado)))
      throw new UnauthorizedException(
        'Credencial de métricas ausente o inválida.',
      );
    return true;
  }
}
