import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  EquipoPsicologiaPort,
  type IntegranteEquipoPsicologia,
} from '../../application/ports/equipo-psicologia.port';

@Injectable()
export class PrismaEquipoPsicologiaAdapter implements EquipoPsicologiaPort {
  constructor(private readonly prisma: PrismaService) {}

  async listarActivos(): Promise<IntegranteEquipoPsicologia[]> {
    const filas = await this.prisma.$queryRaw<
      { id_usuario: string; rol: IntegranteEquipoPsicologia['rol'] }[]
    >`SELECT id_usuario, rol::text AS rol
        FROM usuario.usuarios
       WHERE rol IN ('ADMINISTRATIVO'::usuario.rol_enum, 'COORDINADOR_PSI'::usuario.rol_enum)
         AND estado_cuenta = 'ACTIVA'::usuario.estado_cuenta_enum`;
    return filas.map((f) => ({ idUsuario: f.id_usuario, rol: f.rol }));
  }
}
