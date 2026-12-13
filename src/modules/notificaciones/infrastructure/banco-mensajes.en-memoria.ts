import { randomUUID } from 'node:crypto';
import type { MensajeBanco } from '../domain/mensajes.types';
import {
  BancoMensajesRepository,
  type CambioMensaje,
  type FiltroMensajes,
  type ListaTerminos,
} from '../domain/repositories/banco-mensajes.repository';

/** Doble para pruebas: mismas reglas de contrato que el repositorio real. */
export class BancoMensajesEnMemoria extends BancoMensajesRepository {
  private mensajes: MensajeBanco[] = [];
  private lista: ListaTerminos | null;

  constructor(terminos: string[] | null = null) {
    super();
    this.lista = terminos && { terminos, actualizadoEn: new Date() };
  }

  listar({ tipo, estado, offset, limit }: FiltroMensajes) {
    const todos = this.mensajes.filter(
      (m) => (!tipo || m.tipo === tipo) && (!estado || m.estado === estado),
    );
    return Promise.resolve({
      items: todos.slice(offset, offset + limit),
      total: todos.length,
    });
  }

  crear(_actor: string, nuevo: CambioMensaje) {
    const ahora = new Date();
    const mensaje = {
      ...nuevo,
      idMensaje: randomUUID(),
      creadoEn: ahora,
      actualizadoEn: ahora,
    };
    this.mensajes.push(mensaje);
    return Promise.resolve({ ...mensaje });
  }

  modificar(
    _actor: string,
    id: string,
    decidir: (a: MensajeBanco, t: string[] | null) => CambioMensaje,
  ) {
    const indice = this.mensajes.findIndex((m) => m.idMensaje === id);
    if (indice < 0) return Promise.resolve(null);
    try {
      const actual = this.mensajes[indice];
      const cambio = decidir({ ...actual }, this.lista?.terminos ?? null);
      this.mensajes[indice] = {
        ...actual,
        ...cambio,
        actualizadoEn: new Date(),
      };
      return Promise.resolve({ ...this.mensajes[indice] });
    } catch (error) {
      return Promise.reject(error as Error);
    }
  }

  obtenerTerminos() {
    return Promise.resolve(this.lista);
  }

  reemplazarTerminos(_actor: string, terminos: string[]) {
    const anteriores = this.lista?.terminos ?? [];
    this.lista = { terminos, actualizadoEn: new Date() };
    return Promise.resolve({
      anteriores,
      actualizadoEn: this.lista.actualizadoEn,
      activos: this.mensajes.filter((m) => m.estado === 'ACTIVO'),
    });
  }
}
