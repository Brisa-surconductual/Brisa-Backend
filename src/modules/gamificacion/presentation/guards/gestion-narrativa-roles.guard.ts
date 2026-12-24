import {
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { RolesGuard } from '../../../../shared/presentation/guards/role-guard';

/** RolesGuard con el mensaje de 403 que fija el RF-105. */
@Injectable()
export class GestionNarrativaRolesGuard extends RolesGuard {
  override canActivate(context: ExecutionContext): boolean {
    try {
      return super.canActivate(context);
    } catch (error: unknown) {
      if (!(error instanceof ForbiddenException)) throw error;
      throw new ForbiddenException(
        'No tiene permisos para modificar la arquitectura narrativa del módulo.',
      );
    }
  }
}
