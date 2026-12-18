import * as fs from 'fs/promises';
import * as path from 'path';
import type { MotivoRecuperacionNoDisponible } from '../../application/ports/email';
import { EstadoCuenta } from '../../domain/enums/estado-cuenta';

export class TemplateEngine {
  static renderRecuperacionNoDisponible(
    estado: MotivoRecuperacionNoDisponible,
  ): Promise<string> {
    return this.render('recuperacion-no-disponible.html', {
      motivo: estado === EstadoCuenta.BLOQUEADA ? 'bloqueada' : 'inactiva',
    });
  }

  static async render(
    template: string,
    variables: Record<string, string>,
  ): Promise<string> {
    const ruta = path.join(__dirname, 'templates', template);

    let html = await fs.readFile(ruta, 'utf8');

    for (const [key, value] of Object.entries(variables)) {
      html = html.replaceAll(`{{${key}}}`, value);
    }

    return html;
  }
}
