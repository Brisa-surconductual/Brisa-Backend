import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const fuentes = (carpeta: string): string[] =>
  readdirSync(carpeta, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(carpeta, entrada.name);
    if (entrada.isDirectory()) return fuentes(ruta);
    return ruta.endsWith('.ts') ? [ruta] : [];
  });

// RF-118: si M-06 falla, el diario y el chat siguen. Se garantiza no dependiendo de él.
describe.each(['diario', 'chat'])('M-06 no es dependencia de %s', (modulo) => {
  it('ningún archivo importa gamificacion', () => {
    const dependientes = fuentes(join(__dirname, '..', modulo)).filter((ruta) =>
      /from '[^']*\/gamificacion\//u.test(readFileSync(ruta, 'utf8')),
    );

    expect(dependientes).toEqual([]);
  });
});
