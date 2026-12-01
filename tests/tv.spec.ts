import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { blockEspn } from './espn';

const M3U = `#EXTM3U
#EXTINF:-1 tvg-id="Uno.br" tvg-logo="https://i.example.org/uno.png" group-title="News",TV Uno (720p)
https://tv.example.org/canal-uno.webm
#EXTINF:-1 tvg-id="Dos.br" tvg-logo="https://i.example.org/dos.png" group-title="Music;Entertainment",TV Dos [Not 24/7]
https://tv.example.org/canal-dos.webm
#EXTINF:-1 tvg-id="Tres.br" group-title="Movies",TV Tres
http://203.0.113.7:8000/tres
`;

test.beforeEach(async ({ context }) => {
  await blockEspn(context);
  const webm = readFileSync('public/demo/senal-de-prueba.webm');
  const png = readFileSync('public/icons/icon-192.png');
  await context.route('https://listas.example.org/**', (r) => r.fulfill({ status: 200, contentType: 'audio/x-mpegurl', headers: { 'access-control-allow-origin': '*' }, body: M3U }));
  await context.route('https://tv.example.org/**', (r) => r.fulfill({ status: 200, contentType: 'video/webm', headers: { 'access-control-allow-origin': '*' }, body: webm }));
  await context.route('https://i.example.org/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: png }));
});

test('TV: añadir una lista, sintonizar, zapping, buscar, favoritos y canales http en web https', async ({ page, context }, info) => {
  // Simula que la app se sirve por https (como en GitHub Pages)
  await context.addInitScript(() => ((globalThis as { __TELE90_PROTOCOL__?: string }).__TELE90_PROTOCOL__ = 'https:'));
  await page.goto('/');
  await page.getByTestId('tv-link').click();
  await expect(page.getByTestId('tv-page')).toBeVisible();
  await expect(page.getByText('Canales de Brasil')).toHaveCount(0);
  await page.getByTestId('tv-url').fill('https://listas.example.org/mi-lista.m3u');
  await page.getByRole('button', { name: 'Añadir lista' }).click();

  const channels = page.getByTestId('tv-channels').locator('.tv-ch');
  await expect(channels).toHaveCount(3);
  await expect(page.locator('.panel:not(.tv-add)', { hasText: 'Tus listas' })).toContainText('1 van por http');
  await expect(channels.first()).toContainText('TV Uno');
  await expect(channels.first()).toContainText('Noticias, 720p');

  await channels.first().locator('.tv-ch-main').click();
  await expect(page.getByTestId('tv-led')).toHaveText('CH 001');
  await expect(page.getByTestId('video')).toBeVisible();
  await page.getByTestId('tv-next').click();
  await expect(page.getByTestId('tv-led')).toHaveText('CH 002');
  await expect(page.locator('.tv-current')).toContainText('TV Dos');

  // Canal http: no se intenta dentro de la web https; se ofrece abrirlo fuera
  await page.getByTestId('tv-next').click();
  await expect(page.getByTestId('tv-led')).toHaveText('CH 003');
  const outside = page.getByTestId('tv-outside');
  await expect(outside).toContainText('Este canal va por http');
  await expect(outside.getByRole('link', { name: 'Abrir en otra pestaña' })).toHaveAttribute('href', 'http://203.0.113.7:8000/tres');
  await expect(outside.getByRole('button', { name: 'Copiar enlace' })).toBeVisible();
  if (info.project.name === 'movil') {
    await expect(outside.getByRole('link', { name: 'Abrir en VLC' })).toHaveAttribute('href', /^intent:\/\/203\.0\.113\.7:8000\/tres#Intent;scheme=http;.*package=org\.videolan\.vlc/);
  } else {
    await expect(outside.getByRole('button', { name: 'Descargar para VLC' })).toBeVisible();
  }

  await page.getByTestId('tv-search').fill('uno');
  await expect(channels).toHaveCount(1);
  await channels.first().getByRole('button', { name: 'Añadir TV Uno a favoritos' }).click();
  await page.getByTestId('tv-search').fill('');
  await page.getByRole('button', { name: 'Favoritos', exact: true }).click();
  await expect(channels).toHaveCount(1);

  // Se recuerda la lista y el último canal
  await page.reload();
  await expect(page.getByTestId('tv-led')).toHaveText('CH 003');
});

test('TV: en web https, una lista http por dirección explica cómo subirla como archivo', async ({ page, context }) => {
  await context.addInitScript(() => ((globalThis as { __TELE90_PROTOCOL__?: string }).__TELE90_PROTOCOL__ = 'https:'));
  await page.goto('/#/tv');
  await page.getByTestId('tv-url').fill('http://listas.example.org/lista.m3u');
  await page.getByRole('button', { name: 'Añadir lista' }).click();
  await expect(page.locator('.tv-add [role=alert]')).toContainText('súbelo con «Desde archivo»');
});

test('TV: una dirección que no es una lista M3U se rechaza con un aviso', async ({ page, context }) => {
  await context.route('https://no-es-lista.example.org/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', headers: { 'access-control-allow-origin': '*' }, body: '<html>hola</html>' }));
  await page.goto('/#/tv');
  await page.getByTestId('tv-url').fill('https://no-es-lista.example.org/lista');
  await page.getByRole('button', { name: 'Añadir lista' }).click();
  await expect(page.locator('.tv-add [role=alert]')).toContainText('no parece una lista M3U');
});

test('TV: si la app se abre por http, los canales http se ven dentro', async ({ page, context }) => {
  const webm = readFileSync('public/demo/senal-de-prueba.webm');
  await context.route('http://203.0.113.7:8000/**', (r) => r.fulfill({ status: 200, contentType: 'video/webm', headers: { 'access-control-allow-origin': '*' }, body: webm }));
  await page.goto('/#/tv');
  await page.getByTestId('tv-url').fill('https://listas.example.org/mi-lista.m3u');
  await page.getByRole('button', { name: 'Añadir lista' }).click();
  await page.getByTestId('tv-channels').locator('.tv-ch', { hasText: 'TV Tres' }).locator('.tv-ch-main').click();
  await expect(page.getByTestId('tv-outside')).toHaveCount(0);
  await expect(page.getByTestId('video')).toBeVisible();
  await expect(page.locator('.tv-current')).toContainText('TV Tres');
});

/** Hora XMLTV («20261201074900 +0000») a partir de ahora ± minutos. */
const xt = (min: number) => {
  const d = new Date(Date.now() + min * 60_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}00 +0000`;
};
const guia = () => `<?xml version="1.0" encoding="UTF-8"?>
<tv generator-info-name="prueba">
  <channel id="Uno.br"><display-name>TV Uno</display-name></channel>
  <channel id="DOS-HD"><display-name>TV Dos HD</display-name><display-name>TV Dos FHD</display-name></channel>
  <programme start="${xt(-200)}" stop="${xt(-30)}" channel="Uno.br"><title>Ya acabó</title></programme>
  <programme start="${xt(-30)}" stop="${xt(30)}" channel="Uno.br"><title>Telediario &amp; Deportes</title><desc>Las noticias del día.</desc><category>Noticias</category></programme>
  <programme start="${xt(30)}" stop="${xt(90)}" channel="Uno.br"><title>Fútbol: Flamengo - Palmeiras</title></programme>
  <programme start="${xt(-10)}" stop="${xt(50)}" channel="DOS-HD"><title>Clip Show</title></programme>
  <programme start="${xt(3000)}" stop="${xt(3060)}" channel="DOS-HD"><title>Demasiado lejos</title></programme>
</tv>`;

test('TV: guía XMLTV comprimida por dirección: ahora y después por tvg-id y por nombre', async ({ page, context }) => {
  const { gzipSync } = await import('node:zlib');
  await context.route('https://guia.example.org/**', (r) => r.fulfill({ status: 200, contentType: 'application/gzip', headers: { 'access-control-allow-origin': '*' }, body: gzipSync(guia()) }));
  await page.goto('/#/tv');
  await page.getByTestId('tv-url').fill('https://listas.example.org/mi-lista.m3u');
  await page.getByRole('button', { name: 'Añadir lista' }).click();
  await expect(page.locator('.tv-add [role=status]')).toContainText('3 canales');

  await page.getByTestId('tv-url').fill('https://guia.example.org/guiatv.xml.gz');
  await page.getByRole('button', { name: 'Añadir lista' }).click();
  await expect(page.locator('.tv-add [role=status]')).toContainText('Guía «guiatv» cargada: 4 programas de 2 canales');
  await expect(page.getByTestId('tv-guides')).toContainText('2 de 3 canales');

  const channels = page.getByTestId('tv-channels').locator('.tv-ch');
  await expect(channels.nth(0).locator('.tv-ch-epg')).toContainText('Telediario & Deportes');
  await expect(channels.nth(1).locator('.tv-ch-epg')).toContainText('Clip Show'); // «TV Dos» ↔ «TV Dos HD»
  await expect(channels.nth(2).locator('.tv-ch-epg')).toHaveCount(0);

  await channels.nth(0).locator('.tv-ch-main').click();
  const epg = page.getByTestId('tv-epg');
  await expect(epg).toContainText('Ahora');
  await expect(epg).toContainText('Telediario & Deportes');
  await expect(epg).toContainText('Las noticias del día.');
  await expect(epg).toContainText('Fútbol: Flamengo - Palmeiras');
  await expect(epg).not.toContainText('Ya acabó');

  // Se guarda en el navegador
  await page.reload();
  await expect(page.getByTestId('tv-epg')).toContainText('Telediario & Deportes');
});

test('TV: guía XMLTV desde archivo y listas con cabeceras de Kodi o sin #EXTINF', async ({ page }) => {
  await page.goto('/#/tv');
  const m3u = `#EXTM3U url-tvg="https://guia.example.org/otra.xml"
#EXTINF:-1 tvg-id="Uno.br" group-title="News",TV Uno, edición Río
https://tv.example.org/uno.m3u8|User-Agent=Mozilla/5.0 (Windows NT 10.0)
#EXTINF:-1,Canal raro
rtmp://example.org/live
https://tv.example.org/directo/cuatro.m3u8
`;
  await page.getByTestId('tv-file').setInputFiles({ name: 'kodi.m3u', mimeType: 'audio/x-mpegurl', buffer: Buffer.from(m3u) });
  await expect(page.locator('.tv-add [role=status]')).toContainText('Lista «kodi» añadida: 2 canales. Trae su propia guía');
  const channels = page.getByTestId('tv-channels').locator('.tv-ch');
  await expect(channels.nth(0)).toContainText('TV Uno, edición Río');
  await expect(channels.nth(1)).toContainText('cuatro.m3u8');
  await expect(page.locator('.panel:not(.tv-add)', { hasText: 'Tus listas' })).toContainText('1 de tipo rtmp');
  await expect(page.getByRole('button', { name: 'Cargar su guía' })).toBeVisible();

  await page.getByTestId('tv-file').setInputFiles({ name: 'guia.xml', mimeType: 'text/xml', buffer: Buffer.from(guia()) });
  await expect(page.locator('.tv-add [role=status]')).toContainText('Guía «guia» cargada');
  await expect(channels.nth(0).locator('.tv-ch-epg')).toContainText('Telediario');
});

test('TV: al cambiar de lista con una categoría elegida no se queda vacía', async ({ page }) => {
  await page.goto('/#/tv');
  await page.getByTestId('tv-url').fill('https://listas.example.org/mi-lista.m3u');
  await page.getByRole('button', { name: 'Añadir lista' }).click();
  await page.getByTestId('tv-file').setInputFiles({ name: 'otra.m3u', mimeType: 'audio/x-mpegurl', buffer: Buffer.from('#EXTM3U\n#EXTINF:-1 group-title="Sports",Deportes 1\nhttps://tv.example.org/d1.webm\n') });
  const channels = page.getByTestId('tv-channels').locator('.tv-ch');
  await page.getByRole('button', { name: 'Deportes', exact: true }).click();
  await expect(channels).toHaveCount(1);
  await page.getByRole('tab', { name: 'Mi lista' }).click();
  await expect(channels).toHaveCount(3);
});
