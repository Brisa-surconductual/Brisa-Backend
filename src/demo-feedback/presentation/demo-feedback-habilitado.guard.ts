import {
  type CanActivate,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

/**
 * El endpoint solo existe en los entornos de demo (`DEMO_FEEDBACK_ENABLED=true`).
 * Se lee en cada petición porque `config/.env` se carga después de importar
 * los módulos.
 */
@Injectable()
export class DemoFeedbackHabilitadoGuard implements CanActivate {
  canActivate(): boolean {
    if (process.env.DEMO_FEEDBACK_ENABLED !== 'true') {
      throw new NotFoundException();
    }
    return true;
  }
}
