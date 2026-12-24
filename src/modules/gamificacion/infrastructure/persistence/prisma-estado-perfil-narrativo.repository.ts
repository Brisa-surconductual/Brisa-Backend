import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { EstadoPerfil } from '../../domain/enums/estado-perfil.enum';
import type { EstadoPerfilNarrativoRepository } from '../../domain/repositories/estado-perfil-narrativo.repository';
import { PrismaDelEstudianteRepository } from './prisma-del-estudiante.repository';

@Injectable()
export class PrismaEstadoPerfilNarrativoRepository
  extends PrismaDelEstudianteRepository
  implements EstadoPerfilNarrativoRepository
{
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  tienePerfilActivo(idUsuario: string): Promise<boolean> {
    return this.delEstudiante(
      idUsuario,
      async (filtro) =>
        (await this.prisma.perfil_narrativo.count({
          where: { estado: EstadoPerfil.ACTIVO, ...filtro },
        })) > 0,
    );
  }
}
