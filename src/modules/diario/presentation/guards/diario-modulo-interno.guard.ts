import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ModuloInternoAuthGuard } from '../../../cronograma/presentation/guards/modulo-interno-auth.guard';

@Injectable()
export class DiarioModuloInternoGuard implements CanActivate {
  constructor(private readonly autenticacion: ModuloInternoAuthGuard) {}

  canActivate(context: ExecutionContext): Promise<boolean> {
    return this.autenticacion.canActivate(context);
  }
}
