import { Injectable } from '@nestjs/common';
import { Prisma, type texto_brisa } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import type { ActorAuditoria } from '../../../../shared/application/ports/auditoria-administrativa.port';
import { PrismaAuditoriaAdministrativaAdapter } from '../../../../shared/infrastructure/persistence/prisma-auditoria-administrativa.adapter';
import { TextoBrisa } from '../../domain/entities/texto-brisa.entity';
import { EstadoRecursoBrisa as Estado } from '../../domain/enums/estado-recurso-brisa.enum';
import { SituacionVoz } from '../../domain/enums/situacion-voz.enum';
import { TonoVoz } from '../../domain/enums/tono-voz.enum';
import { CanalTexto } from '../../domain/enums/canal-texto.enum';
import { ResultadoValidacionLenguaje as Resultado } from '../../domain/enums/resultado-validacion-lenguaje.enum';
import type { FraseBrisa } from '../../domain/policies/voz-brisa.policy';
import {
  TextosBrisaRepository,
  ErrorTextoBrisa,
  type ContextoVoz,
  type ValidarFrase,
} from '../../domain/repositories/textos-brisa.repository';
import { registrarGestionBrisa } from './auditoria-brisa';

type Tx = Prisma.TransactionClient;
const mapear = (fila: texto_brisa) =>
  new TextoBrisa({
    idTexto: fila.id_texto,
    idSerie: fila.id_serie,
    version: fila.version,
    situacion: fila.situacion as SituacionVoz,
    tono: fila.tono as TonoVoz,
    canal: fila.canal as CanalTexto,
    texto: fila.texto,
    estado: fila.estado as Estado,
    creadoPor: fila.creado_por,
    resultadoValidacion: fila.resultado_validacion as Resultado | null,
    fechaCreacion: fila.fecha_creacion,
  });

const estado = (fila: texto_brisa) => ({
  estado_recurso: fila.estado,
  id_version: fila.id_texto,
  version: fila.version,
  resultado_validacion_lenguaje: fila.resultado_validacion,
});

@Injectable()
export class PrismaTextosBrisaRepository implements TextosBrisaRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: PrismaAuditoriaAdministrativaAdapter,
  ) {}

  async listar() {
    const filas = await this.prisma.texto_brisa.findMany({
      orderBy: [{ situacion: 'asc' }, { canal: 'asc' }, { version: 'desc' }],
    });
    return filas.map(mapear);
  }

  async alertas() {
    return this.prisma.$queryRaw<(ContextoVoz & { detectadaEn: Date })[]>`
      SELECT situacion::text AS situacion, canal::text AS canal, detectada_en AS "detectadaEn"
      FROM gamificacion.alerta_voz_brisa ORDER BY detectada_en, situacion, canal`;
  }

  async guardar(
    actor: ActorAuditoria,
    frase: FraseBrisa,
    resultado: Resultado,
    idAnterior?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const contexto = { situacion: frase.situacion, canal: frase.canal };
      await this.bloquear(tx, contexto);
      const anterior = await tx.texto_brisa.findFirst({
        where: contexto,
        orderBy: { version: 'desc' },
      });
      if (idAnterior) {
        const pieza = mapear(await this.buscar(tx, idAnterior)).datos;
        if (pieza.situacion !== frase.situacion || pieza.canal !== frase.canal)
          throw new ErrorTextoBrisa(
            409,
            'La situación y el canal de una serie son fijos.',
          );
      }
      const fila = await tx.texto_brisa.create({
        data: {
          ...frase,
          creado_por: actor.idUsuario,
          resultado_validacion: resultado,
          id_serie: anterior?.id_serie,
          version: (anterior?.version ?? 0) + 1,
        },
      });
      await this.registrar(tx, actor, anterior, fila, 'VALIDAR');
      return mapear(fila);
    });
  }

  async publicar(
    actor: ActorAuditoria,
    id: string,
    validar: ValidarFrase,
    restaurar?: number,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const base = await this.buscar(tx, id);
      const contexto = {
        situacion: base.situacion as SituacionVoz,
        canal: base.canal as CanalTexto,
      };
      await this.bloquear(tx, contexto);
      const fila =
        restaurar === undefined
          ? await this.buscar(tx, id)
          : await tx.texto_brisa.findUnique({
              where: {
                id_serie_version: {
                  id_serie: base.id_serie,
                  version: restaurar,
                },
              },
            });
      if (!fila)
        throw new ErrorTextoBrisa(404, 'No existe la versión solicitada.');
      const anterior = await tx.texto_brisa.findFirst({
        where: { ...contexto, estado: Estado.PUBLICADO },
      });
      const texto = mapear(fila);
      if (texto.datos.estado === Estado.PUBLICADO) return texto;
      if (
        texto.datos.estado !==
        (restaurar === undefined ? Estado.BORRADOR : Estado.ARCHIVADO)
      )
        throw new ErrorTextoBrisa(
          409,
          'La versión no está en el estado requerido para esta acción.',
        );
      const resultado = validar(texto.datos);
      if (resultado !== Resultado.APROBADO) {
        const rechazado = await tx.texto_brisa.update({
          where: { id_texto: fila.id_texto },
          data: { resultado_validacion: resultado, estado: Estado.BORRADOR },
        });
        await this.registrar(tx, actor, fila, rechazado, 'VALIDAR');
        return mapear(rechazado);
      }
      if (anterior)
        await tx.texto_brisa.update({
          where: { id_texto: anterior.id_texto },
          data: { estado: Estado.ARCHIVADO },
        });
      const publicado = await tx.texto_brisa.update({
        where: { id_texto: fila.id_texto },
        data: { estado: Estado.PUBLICADO, resultado_validacion: resultado },
      });
      await tx.$executeRaw`DELETE FROM gamificacion.alerta_voz_brisa
        WHERE situacion=${contexto.situacion}::gamificacion.situacion_voz_enum
          AND canal=${contexto.canal}::gamificacion.canal_texto_enum`;
      await this.registrar(
        tx,
        actor,
        anterior ?? fila,
        publicado,
        restaurar === undefined ? 'PUBLICAR' : 'RESTAURAR',
      );
      return mapear(publicado);
    });
  }

  async resolver(contexto: ContextoVoz, validar: ValidarFrase) {
    const vigente = async (tx: Tx) => {
      const fila = await tx.texto_brisa.findFirst({
        where: {
          ...contexto,
          estado: Estado.PUBLICADO,
          resultado_validacion: Resultado.APROBADO,
        },
      });
      if (!fila) return null;
      const texto = mapear(fila);
      return validar(texto.datos) === Resultado.APROBADO ? texto : null;
    };
    const texto = await vigente(this.prisma);
    if (texto) return texto;
    return this.prisma.$transaction(async (tx) => {
      await this.bloquear(tx, contexto);
      const publicado = await vigente(tx);
      if (publicado) return publicado;
      await tx.$executeRaw`INSERT INTO gamificacion.alerta_voz_brisa(situacion,canal)
        VALUES(${contexto.situacion}::gamificacion.situacion_voz_enum,${contexto.canal}::gamificacion.canal_texto_enum)
        ON CONFLICT (situacion,canal) DO NOTHING`;
      return null;
    });
  }

  private async buscar(tx: Tx, id: string) {
    const fila = await tx.texto_brisa.findUnique({ where: { id_texto: id } });
    if (!fila) throw new ErrorTextoBrisa(404, 'No existe el texto solicitado.');
    return fila;
  }

  private async bloquear(tx: Tx, contexto: ContextoVoz) {
    const llave =
      'gamificacion.voz:' + contexto.situacion + ':' + contexto.canal;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${llave},0))`;
  }

  private async registrar(
    tx: Tx,
    actor: ActorAuditoria,
    anterior: texto_brisa | null,
    nuevo: texto_brisa,
    accion: string,
  ) {
    await registrarGestionBrisa(tx, this.auditoria, actor, {
      id: nuevo.id_serie,
      recurso: 'TEXTO_BRISA',
      anterior: anterior && estado(anterior),
      nuevo: estado(nuevo),
      detalle: {
        accion,
        version: nuevo.version,
        situacion: nuevo.situacion,
        canal: nuevo.canal,
        estado: nuevo.estado,
        resultado_validacion_lenguaje: nuevo.resultado_validacion,
      },
    });
  }
}
