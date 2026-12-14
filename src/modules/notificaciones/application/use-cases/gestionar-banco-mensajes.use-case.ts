import { Injectable } from '@nestjs/common';
import {
  BancoMensajesError,
  type MensajeBanco,
  type TipoMensaje,
} from '../../domain/mensajes.types';
import {
  prepararContenido,
  prepararMomentos,
} from '../../domain/policies/mensaje.policy';
import {
  detectarTerminos,
  normalizarTexto,
  prepararTerminos,
} from '../../domain/policies/terminos.policy';
import {
  BancoMensajesRepository,
  type CambioMensaje,
  type FiltroMensajes,
} from '../../domain/repositories/banco-mensajes.repository';

export interface NuevoMensaje {
  tipo: TipoMensaje;
  contenido: string;
  momentos?: string[];
}
export type CambiosMensaje = Partial<NuevoMensaje>;

/** RF-86 y RF-85: condiciones que todo mensaje ACTIVO debe cumplir. */
function validarActivacion(
  mensaje: CambioMensaje,
  terminos: string[] | null,
): CambioMensaje {
  if (mensaje.momentos.length === 0)
    throw new BancoMensajesError('MENSAJE_ACTIVO_SIN_MOMENTO');
  if (!terminos) throw new BancoMensajesError('LISTA_TERMINOS_NO_CONFIGURADA');
  const detectados = detectarTerminos(mensaje.contenido, terminos);
  if (detectados.length > 0)
    throw new BancoMensajesError('TERMINOS_RESTRINGIDOS', detectados);
  return { ...mensaje, estado: 'ACTIVO', validadoEn: new Date() };
}

/** Banco de mensajes de notificación (RF-84, RF-85 y RF-86). */
@Injectable()
export class GestionarBancoMensajesUseCase {
  constructor(private readonly banco: BancoMensajesRepository) {}

  listar(filtro: FiltroMensajes) {
    return this.banco.listar(filtro);
  }

  async crear(actor: string, entrada: NuevoMensaje): Promise<MensajeBanco> {
    return await this.banco.crear(actor, {
      tipo: entrada.tipo,
      contenido: prepararContenido(entrada.contenido),
      momentos: prepararMomentos(entrada.momentos ?? []),
      estado: 'INACTIVO',
      validadoEn: null,
    });
  }

  async editar(
    actor: string,
    id: string,
    entrada: CambiosMensaje,
  ): Promise<MensajeBanco> {
    const contenido =
      entrada.contenido === undefined
        ? undefined
        : prepararContenido(entrada.contenido);
    const momentos = entrada.momentos && prepararMomentos(entrada.momentos);
    return await this.modificar(actor, id, (actual, terminos) => {
      const cambio = {
        ...actual,
        tipo: entrada.tipo ?? actual.tipo,
        contenido: contenido ?? actual.contenido,
        momentos: momentos ?? actual.momentos,
      };
      if (actual.estado === 'ACTIVO')
        return validarActivacion(cambio, terminos);
      return { ...cambio, validadoEn: null };
    });
  }

  async activar(actor: string, id: string): Promise<MensajeBanco> {
    return await this.modificar(actor, id, (actual, terminos) =>
      actual.estado === 'ACTIVO' ? actual : validarActivacion(actual, terminos),
    );
  }

  async inactivar(actor: string, id: string): Promise<MensajeBanco> {
    return await this.modificar(actor, id, (actual) => ({
      ...actual,
      estado: 'INACTIVO',
    }));
  }

  async obtenerTerminos() {
    const lista = await this.banco.obtenerTerminos();
    if (!lista) throw new BancoMensajesError('LISTA_TERMINOS_NO_CONFIGURADA');
    return lista;
  }

  /** No es retroactivo: informa los activos que contienen términos nuevos. */
  async actualizarTerminos(actor: string, entrada: string[]) {
    const terminos = prepararTerminos(entrada);
    const { anteriores, actualizadoEn, activos } =
      await this.banco.reemplazarTerminos(actor, terminos);
    const previos = new Set(anteriores.map(normalizarTexto));
    const nuevos = terminos.filter((t) => !previos.has(normalizarTexto(t)));
    return {
      terminos,
      actualizadoEn,
      afectados: activos.flatMap(({ idMensaje, contenido, tipo, momentos }) => {
        const detectados = detectarTerminos(contenido, nuevos);
        return detectados.length > 0
          ? [{ idMensaje, contenido, tipo, momentos, terminos: detectados }]
          : [];
      }),
    };
  }

  private async modificar(
    actor: string,
    id: string,
    decidir: (a: MensajeBanco, t: string[] | null) => CambioMensaje,
  ): Promise<MensajeBanco> {
    const mensaje = await this.banco.modificar(actor, id, decidir);
    if (!mensaje) throw new BancoMensajesError('MENSAJE_NO_ENCONTRADO');
    return mensaje;
  }
}
