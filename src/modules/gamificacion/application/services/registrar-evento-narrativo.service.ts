import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { ActorAuditoria } from '../../../../shared/application/ports/auditoria-administrativa.port';
import type { RegistroBitacora } from '../../domain/entities/registro-bitacora.entity';
import { TipoEventoNarrativo } from '../../domain/enums/tipo-evento-narrativo.enum';
import {
  crearRegistroBitacora,
  type EventoNarrativo,
} from '../../domain/policies/evento-narrativo.policy';
import { BitacoraNarrativaRepository } from '../../domain/repositories/bitacora-narrativa.repository';
import { EstadoPerfilNarrativoRepository } from '../../domain/repositories/estado-perfil-narrativo.repository';
import { EventoDeOtroUsuarioException } from '../exceptions/evento-de-otro-usuario.exception';
import { ColaBitacoraPort } from '../ports/cola-bitacora.port';
import { RegistroNarrativoPort } from '../ports/registro-narrativo.port';
import { RegistrarAccesoAjenoService } from './registrar-acceso-ajeno.service';

/** Tras estos cambios no hay perfil activo (o nunca lo hubo, en Brisa). */
const SIN_EXIGIR_PERFIL: ReadonlySet<TipoEventoNarrativo> = new Set([
  TipoEventoNarrativo.DESACTIVACION_MODULO,
  TipoEventoNarrativo.GRADUACION_SIMBOLICA,
  TipoEventoNarrativo.GESTION_RECURSO_BRISA,
]);

const DEMORAS_MS = [1000, 2000, 4000, 8000, 16000];

/**
 * RF-119: valida el aviso y lo entrega en segundo plano: cola; si no responde,
 * inserción directa; si tampoco, reintentos en memoria.
 */
@Injectable()
export class RegistrarEventoNarrativoService
  extends RegistroNarrativoPort
  implements OnModuleDestroy
{
  private readonly logger = new Logger(RegistrarEventoNarrativoService.name);
  private detenido = false;
  private readonly pendientes = new Map<string, RegistroBitacora>();

  constructor(
    private readonly cola: ColaBitacoraPort,
    private readonly bitacora: BitacoraNarrativaRepository,
    private readonly perfiles: EstadoPerfilNarrativoRepository,
    private readonly accesos: RegistrarAccesoAjenoService,
  ) {
    super();
  }

  async registrar(
    evento: EventoNarrativo,
    solicitante?: ActorAuditoria,
  ): Promise<void> {
    const registro = crearRegistroBitacora(evento);
    const { idUsuario } = registro.datos;
    if (
      solicitante &&
      solicitante.idUsuario.toLowerCase() !== idUsuario.toLowerCase()
    ) {
      await this.denegar(solicitante);
    }
    // Sin await: registrar no retrasa lo que hace el usuario.
    void this.entregar(registro);
  }

  /** Último intento con lo que sigue en memoria; lo que no entre, al log. */
  async onModuleDestroy(): Promise<void> {
    this.detenido = true;
    const pendientes = [...this.pendientes.values()];
    this.pendientes.clear();
    for (const registro of pendientes) {
      try {
        await this.bitacora.insertar(registro);
      } catch {
        this.avisarPerdido(registro);
      }
    }
  }

  private async denegar(solicitante: ActorAuditoria): Promise<never> {
    await this.accesos.auditar(solicitante, null, {
      motivo: 'EVENTO_DE_OTRO_USUARIO',
    });
    throw new EventoDeOtroUsuarioException();
  }

  private async entregar(registro: RegistroBitacora): Promise<void> {
    const { idRegistro } = registro.datos;
    this.pendientes.set(idRegistro, registro);
    if (await this.almacenar(registro)) this.pendientes.delete(idRegistro);
    // Al apagarse, onModuleDestroy se hace cargo de lo pendiente.
    else if (!this.detenido) {
      this.pendientes.delete(idRegistro);
      this.avisarPerdido(registro);
    }
  }

  /** `false` si no se pudo guardar ni descartar. */
  private async almacenar(registro: RegistroBitacora): Promise<boolean> {
    if (!(await this.debeRegistrarse(registro))) return true;
    try {
      await this.cola.encolar(registro);
      return true;
    } catch {
      this.logger.warn('Cola de la bitácora narrativa no disponible.');
    }
    for (const demora of [0, ...DEMORAS_MS]) {
      if (demora) await this.esperar(demora);
      if (this.detenido) return false;
      try {
        await this.bitacora.insertar(registro);
        return true;
      } catch {
        continue;
      }
    }
    return false;
  }

  private avisarPerdido({ datos }: RegistroBitacora): void {
    // Solo identificador y tipo: el log está menos protegido que la bitácora.
    this.logger.error(
      `No se pudo registrar el evento narrativo ${datos.idRegistro} (${datos.tipoEvento}).`,
    );
  }

  private async debeRegistrarse(registro: RegistroBitacora): Promise<boolean> {
    const { tipoEvento, idUsuario, idRegistro } = registro.datos;
    if (SIN_EXIGIR_PERFIL.has(tipoEvento)) return true;
    try {
      if (await this.perfiles.tienePerfilActivo(idUsuario)) return true;
    } catch {
      return true; // Ante la duda no se pierde el evento.
    }
    this.logger.warn(
      `Evento narrativo ${idRegistro} descartado: sin perfil activo.`,
    );
    return false;
  }

  private esperar(ms: number): Promise<void> {
    return new Promise((resolver) => setTimeout(resolver, ms).unref?.());
  }
}
