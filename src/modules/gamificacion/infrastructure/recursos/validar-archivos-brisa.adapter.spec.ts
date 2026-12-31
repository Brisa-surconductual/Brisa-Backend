import sharp from 'sharp';
import { TipoRecursoBrisa as Tipo } from '../../domain/enums/tipo-recurso-brisa.enum';
import { ValidarArchivosBrisaAdapter } from './validar-archivos-brisa.adapter';

const validar = new ValidarArchivosBrisaAdapter();
const svg = (contenido: string) => ({
  mimetype: 'image/svg+xml',
  buffer: Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
      contenido +
      '</svg>',
  ),
});
const png = async (width: number) => ({
  mimetype: 'image/png',
  buffer: await sharp({
    create: { width, height: width, channels: 4, background: '#40ad81' },
  })
    .png()
    .toBuffer(),
});

describe('RF-169 · formatos de Brisa', () => {
  it('acepta capas y referencias locales con un lienzo común', async () => {
    const archivo = svg(
      '<defs><path id="hoja" d="M0 0L1 2"/></defs><g id="cuerpo"><use href="#hoja"/></g>',
    );
    await expect(
      validar.validar(Tipo.IMAGEN_ETAPA, { archivo }),
    ).resolves.toMatchObject({ lienzo: '0 0 100 100' });
  });

  it.each([
    '<script/>',
    '<g onload="x()"/>',
    '<image href="data:image/png;base64,AA"/>',
    '<use href="https://ejemplo.test/a.svg"/>',
    '<use href="&#x68;ttps://ejemplo.test/"/>',
    '<path fill="url(//ejemplo.test/x)"/>',
    '<foreignObject/>',
    '<text>Historia</text>',
    '<style>@import "x"</style>',
    '<g style="fill:url(https://ejemplo.test)"/>',
    '<g><path></g>',
    '<!DOCTYPE svg>',
    '<?xml-stylesheet href="x"?>',
  ])('rechaza SVG inseguro o inválido %s', async (contenido) => {
    await expect(
      validar.validar(Tipo.ACCESORIO, { archivo: svg(contenido) }),
    ).rejects.toMatchObject({ estado: 422 });
  });

  it('comprueba los bytes y no solo el tipo declarado', async () => {
    const archivo = await png(192);
    await expect(
      validar.validar(Tipo.ACCESORIO, { archivo }),
    ).rejects.toMatchObject({ estado: 415 });
    await expect(
      validar.validar(Tipo.ESCENARIO, {
        archivo: { ...archivo, mimetype: 'image/webp' },
      }),
    ).rejects.toMatchObject({ estado: 415 });
    await expect(
      validar.validar(Tipo.IMAGEN_ETAPA, {
        archivo: svg('<!--' + 'a'.repeat(102400) + '-->'),
      }),
    ).rejects.toMatchObject({ estado: 422 });
  });

  it('exige un WebP opaco y restringe su uso a escenarios', async () => {
    const base = sharp({
      create: { width: 120, height: 80, channels: 4, background: '#00112280' },
    });
    const archivo = {
      mimetype: 'image/webp',
      buffer: await base.clone().webp().toBuffer(),
    };
    await expect(
      validar.validar(Tipo.ESCENARIO, { archivo }),
    ).rejects.toMatchObject({ estado: 422 });
    archivo.buffer = await base.removeAlpha().webp().toBuffer();
    await expect(
      validar.validar(Tipo.ESCENARIO, { archivo }),
    ).resolves.toMatchObject({ pesoKb: 1 });
    await expect(
      validar.validar(Tipo.IMAGEN_ETAPA, { archivo }),
    ).rejects.toMatchObject({ estado: 415 });
  });

  it('valida las tres variantes PNG y la tinta del badge', async () => {
    const archivos = {
      icono_192: await png(192),
      icono_512: await png(512),
      badge: await png(32),
    };
    const tipo = Tipo.IMAGEN_FIJA_NOTIFICACION;
    await expect(validar.validar(tipo, archivos)).resolves.toMatchObject({
      variantes: archivos,
    });
    await expect(
      validar.validar(tipo, { ...archivos, icono_512: archivos.icono_192 }),
    ).rejects.toMatchObject({ estado: 422 });
    await expect(
      validar.validar(tipo, { icono_192: archivos.icono_192 }),
    ).rejects.toMatchObject({ estado: 422 });
    const buffer = await sharp(
      Buffer.from([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 255]),
      { raw: { width: 2, height: 2, channels: 3 } },
    )
      .png()
      .toBuffer();
    await expect(
      validar.validar(tipo, {
        ...archivos,
        badge: { mimetype: 'image/png', buffer },
      }),
    ).rejects.toMatchObject({ estado: 422 });
  });
});
