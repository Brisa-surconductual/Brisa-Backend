import { Injectable } from "@nestjs/common";
import { UsuarioRepository } from "../../domain/repositories/user.repository";
import { PrismaService } from "../../../../../prisma/prisma.service"
import { Usuario } from "../../domain/entities/usuarios.entity";
import { LineaBase } from "../../domain/entities/linea-bases.entity";
import { UsuarioMapper } from "../mappers/user.mapper";
import { LineaBaseMapper } from "../mappers/linea-base.mapper";
import { Sesion } from "../../domain/entities/sesiones.entity";
import { SesionMapper } from "../mappers/sesion.mapper";

@Injectable()
export class PrismaUsuarioRepository implements UsuarioRepository {
  constructor(private readonly prisma: PrismaService) {}
  async actualizarConsentimientoYEstado(
    id_usuario: string,
    id_consentimiento: string,
  ): Promise<boolean> {
    const actualizadas = await this.prisma.$executeRaw`
      UPDATE usuario.usuarios AS u
      SET id_consentimiento = c.id_consentimiento,
          consentimiento_aceptado = true,
          registro_consumo_aceptado = true,
          estado_registro = CASE
            WHEN u.estado_registro = 'PENDIENTE_REVISION' OR NOT EXISTS (
              SELECT 1 FROM usuario.linea_base AS l WHERE l.id_usuario = u.id_usuario
            ) THEN 'PENDIENTE_REVISION'::usuario.estado_registro_enum
            ELSE 'REGISTRO_COMPLETO'::usuario.estado_registro_enum
          END,
          fecha_actualizacion = CURRENT_TIMESTAMP
      FROM usuario.consentimientos AS c
      WHERE u.id_usuario = ${id_usuario}::uuid
        AND c.id_consentimiento = ${id_consentimiento}::uuid AND c.vigente IS TRUE
    `;
    return actualizadas === 1;
  }

  async buscarPorCorreo(correo: string): Promise<Usuario | null> {
    const usuario = await this.prisma.usuarios.findUnique({
      where: {
        correo_electronico: correo,
      },
    });

    if (!usuario) {
      return null;
    }

    return UsuarioMapper.toDomain(usuario);
  }

  async crear(
    usuario: Usuario,
    lineaBase: LineaBase,
    sesion: Sesion,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.usuarios.create({
        data: UsuarioMapper.toPrisma(usuario) as any,
      });

      await tx.linea_base.create({
        data: LineaBaseMapper.toPrisma(lineaBase) as any,
      });

      await tx.sesiones.create({
        data: SesionMapper.toPrisma(sesion) as any,
      });
    });
  }

  async buscarPorId(id_usuario: string): Promise<Usuario | null> {
    const usuario = await this.prisma.usuarios.findUnique({
      where: { id_usuario },
    });

    if (!usuario) return null;

    if (usuario.rol === 'ADMINISTRATIVO') {
      const [permiso] = await this.prisma.$queryRaw<{ activo: boolean }[]>`
        SELECT activo FROM usuario.permiso_diseno_brisa WHERE id_usuario = ${id_usuario}::uuid`;
      return UsuarioMapper.toDomain({ ...usuario, diseno_brisa: permiso?.activo });
    }
    return UsuarioMapper.toDomain(usuario);
  }

  async actualizar(usuario: Usuario): Promise<void> {
    await this.prisma.usuarios.update({
      where: { id_usuario: usuario.id_usuario },
      data: {
        contrasena_hash: usuario.contrasenaHash,
        fecha_actualizacion: usuario.fechaActualizacion,
      },
    });
  }

  async crearAdministrador(usuario: Usuario): Promise<void> {
    await this.prisma.usuarios.create({
      data: UsuarioMapper.toPrisma(usuario) as any,
    });
  }

  async buscarPorTermino(termino: string): Promise<Usuario[]> {
    const terminoLimpio = termino ? termino.trim() : '';

    const usuarios = await this.prisma.usuarios.findMany({
      where: {
        rol: 'ESTUDIANTE', // <-- 1. Filtro estricto para traer solo estudiantes
        ...(terminoLimpio
          ? {
              OR: [
                {
                  correo_electronico: {
                    contains: terminoLimpio,
                    mode: 'insensitive',
                  },
                },
              ],
            }
          : {}),
      },
      take: 10,
    });

    return usuarios.map((u) => UsuarioMapper.toDomain(u));
  }
}
