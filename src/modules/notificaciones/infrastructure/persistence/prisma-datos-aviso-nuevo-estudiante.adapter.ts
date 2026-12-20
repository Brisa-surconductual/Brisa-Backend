import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  DatosAvisoNuevoEstudiantePort,
  type DestinatarioAviso,
} from '../../application/ports/datos-aviso-nuevo-estudiante.port';

@Injectable()
export class PrismaDatosAvisoNuevoEstudianteAdapter implements DatosAvisoNuevoEstudiantePort {
  constructor(private readonly prisma: PrismaService) {}

  async listarDestinatarios(): Promise<DestinatarioAviso[]> {
    const filas = await this.prisma.$queryRaw<
      { id_usuario: string; rol: DestinatarioAviso['rol'] }[]
    >`SELECT id_usuario, rol::text AS rol
        FROM usuario.usuarios
       WHERE rol IN ('ADMINISTRATIVO'::usuario.rol_enum, 'COORDINADOR_PSI'::usuario.rol_enum)
         AND estado_cuenta = 'ACTIVA'::usuario.estado_cuenta_enum`;
    return filas.map((f) => ({ idUsuario: f.id_usuario, rol: f.rol }));
  }

  async obtenerCodigoParticipante(idEstudiante: string): Promise<string> {
    const [fila] = await this.prisma.$queryRaw<{ codigo: string | null }[]>`
      SELECT administrativo.fn_obtener_codigo_participante(${idEstudiante}::uuid) AS codigo`;
    // Sin código no se arma ningún texto parcial (RF-172, FA-5).
    if (!fila?.codigo)
      throw new Error('No fue posible obtener el código de participante.');
    return fila.codigo;
  }
}
