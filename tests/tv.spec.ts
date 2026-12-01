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

const tele = (page: import('@playwright/test').Page) => page.getByTestId('tv-tab-tele').click();
const listas = (page: import('@playwright/test').Page) => page.getByTestId('tv-tab-listas').click();
const msg = (page: import('@playwright/test').Page) => page.locator('.tv-add [role=status]');
/**
 * Abre la tele del centro de la portada. Se pulsa directamente (sin que Playwright desplace
 * antes la fila horizontal, que con el encaje de las teles puede cambiar cuál queda en el centro).
 */
const openActiveTv = (page: import('@playwright/test').Page) => page.locator('.tv[data-active="true"]').dispatchEvent('click');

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
  await expect(page.getByTestId('tv-lists-panel')).toContainText('1 van por http');
  await page.getByRole('button', { name: 'Ver canales' }).click();

  const channels = page.getByTestId('tv-channels').locator('.tv-ch');
  await expect(channels).toHaveCount(3);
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
  await tele(page);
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
  await tele(page);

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
  await expect(page.getByTestId('tv-lists-panel')).toContainText('1 de tipo rtmp');
  await expect(page.getByRole('button', { name: 'Cargar su guía' })).toBeVisible();
  await page.getByTestId('tv-file').setInputFiles({ name: 'guia.xml', mimeType: 'text/xml', buffer: Buffer.from(guia()) });
  await expect(page.locator('.tv-add [role=status]')).toContainText('Guía «guia» cargada');

  await tele(page);
  const channels = page.getByTestId('tv-channels').locator('.tv-ch');
  await expect(channels.nth(0)).toContainText('TV Uno, edición Río');
  await expect(channels.nth(1)).toContainText('cuatro.m3u8');
  await expect(channels.nth(0).locator('.tv-ch-epg')).toContainText('Telediario');
});

test('TV: al cambiar de lista con una categoría elegida no se queda vacía', async ({ page }) => {
  await page.goto('/#/tv');
  await page.getByTestId('tv-url').fill('https://listas.example.org/mi-lista.m3u');
  await page.getByRole('button', { name: 'Añadir lista' }).click();
  await page.getByTestId('tv-file').setInputFiles({ name: 'otra.m3u', mimeType: 'audio/x-mpegurl', buffer: Buffer.from('#EXTM3U\n#EXTINF:-1 group-title="Sports",Deportes 1\nhttps://tv.example.org/d1.webm\n') });
  await expect(msg(page)).toContainText('Lista «otra»');
  await tele(page);
  const channels = page.getByTestId('tv-channels').locator('.tv-ch');
  await page.getByRole('button', { name: 'Deportes', exact: true }).click();
  await expect(channels).toHaveCount(1);
  await page.getByRole('tab', { name: 'Mi lista' }).click();
  await expect(channels).toHaveCount(3);
});

test('TV: la programación enseña todos los canales de la guía, quita etiquetas de Kodi y deja ver los de tus listas', async ({ page, context }) => {
  const kodi = guia()
    .replace('<title>Telediario &amp; Deportes</title>', '<title>Telediario [COLOR tomato]T1 E2[/COLOR]</title><sub-title>[COLOR SlateBlue]Noticias[/COLOR] | [COLOR gold]★7/10[/COLOR]</sub-title><icon src="https://i.example.org/poster.png" />')
    .replace('</tv>', `<channel id="Solo.Guia"><display-name>Canal Solo Guía</display-name></channel><programme start="${xt(-5)}" stop="${xt(55)}" channel="Solo.Guia"><title>Documental</title></programme></tv>`);
  await context.route('https://guia.example.org/**', (r) => r.fulfill({ status: 200, contentType: 'text/xml', headers: { 'access-control-allow-origin': '*' }, body: kodi }));
  await page.goto('/#/tv');
  await page.getByTestId('tv-url').fill('https://listas.example.org/mi-lista.m3u');
  await page.getByRole('button', { name: 'Añadir lista' }).click();
  await page.getByTestId('tv-url').fill('https://guia.example.org/kodi.xml');
  await page.getByRole('button', { name: 'Añadir lista' }).click();
  await expect(page.locator('.tv-add [role=status]')).toContainText('cargada');

  await page.getByTestId('tv-mode-guia').click();
  const full = page.getByTestId('tv-full');
  await expect(full).toContainText('3 canales en tus guías · 2 los puedes ver');
  // Parrilla: canales en filas con sus programas; al tocar uno, su ficha
  const grid = page.getByTestId('tv-grid');
  await expect(grid.locator('.grid-row')).toHaveCount(3);
  await expect(grid.locator('.grid-prog[data-live]').first()).toBeVisible();
  await grid.locator('.grid-prog', { hasText: 'Telediario T1 E2' }).click();
  await expect(page.getByTestId('tv-grid-detail')).toContainText('Noticias | ★7/10');
  await expect(grid.locator('.grid-row').nth(2)).toContainText('Canal Solo Guía');
  await page.getByTestId('tv-view-list').click();
  const rows = full.locator('.tv-full-row');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('Telediario T1 E2');
  await expect(rows.nth(0)).not.toContainText('[COLOR');
  await expect(rows.nth(2)).toContainText('Canal Solo Guía');
  await expect(rows.nth(2)).toContainText('Solo guía');

  await rows.nth(0).locator('.tv-full-main').click();
  await expect(rows.nth(0).locator('.tv-full-detail')).toContainText('Noticias | ★7/10');
  await expect(rows.nth(0).locator('.tv-full-poster')).toHaveAttribute('src', 'https://i.example.org/poster.png');

  await full.getByRole('button', { name: 'Solo los que puedo ver' }).click();
  await expect(rows).toHaveCount(2);
  await rows.nth(1).getByRole('button', { name: 'Ver' }).click();
  await expect(page.getByTestId('tv-led')).toHaveText('CH 002');
  await expect(page.getByTestId('tv-epg')).toContainText('Clip Show');
});

test('TV: si el servidor no deja leer la lista (CORS), explica cómo descargarla y subirla, y acepta archivos «get.php»', async ({ page, context }) => {
  await context.route('https://panel.example.org/**', (r) => r.abort('accessdenied')); // el navegador lo ve igual que un bloqueo CORS
  await page.goto('/#/tv');
  await page.getByTestId('tv-url').fill('https://panel.example.org/get.php?type=m3u_plus');
  await page.getByRole('button', { name: 'Añadir lista' }).click();
  const alert = page.locator('.tv-add [role=alert]');
  await expect(alert).toContainText('permisos CORS');
  await expect(alert.getByRole('link', { name: 'abre la dirección' })).toHaveAttribute('href', 'https://panel.example.org/get.php?type=m3u_plus');
  await page.getByTestId('tv-file').setInputFiles({ name: 'get.php', mimeType: 'application/octet-stream', buffer: Buffer.from(M3U) });
  await expect(page.locator('.tv-add [role=status]')).toContainText('3 canales');
});

test('TV: emisiones MPEG-TS (listas con output=mpegts) se ven con mpegts.js; las HEVC avisan y ofrecen VLC', async ({ page, context }) => {
  const h264 = readFileSync('tests/fixtures/h264.ts');
  const hevc = readFileSync('tests/fixtures/hevc.ts');
  const cors = { 'access-control-allow-origin': '*' };
  await context.route('https://panel.example.org/**', (r) => {
    const u = r.request().url();
    if (u.endsWith('/302')) return r.fulfill({ status: 200, contentType: 'video/mp2t', headers: cors, body: hevc });
    if (u.endsWith('/303')) return r.fulfill({ status: 200, contentType: 'video/mp2t', headers: cors, body: readFileSync('tests/fixtures/ac3.ts') });
    return r.fulfill({ status: 200, contentType: 'video/mp2t', headers: cors, body: h264 });
  });
  const m3u = `#EXTM3U
#EXTINF:-1 tvg-id="" group-title="Directo",Canal TS
https://panel.example.org/usuario/clave/301
#EXTINF:-1 group-title="Directo",Canal HEVC
https://panel.example.org/usuario/clave/302
#EXTINF:-1 group-title="Directo",Canal sin extensión
https://panel.example.org/emision/canal
#EXTINF:-1 group-title="Directo",Canal AC-3
https://panel.example.org/usuario/clave/303
`;
  await page.goto('/#/tv');
  await page.getByTestId('tv-file').setInputFiles({ name: 'panel.m3u', mimeType: 'audio/x-mpegurl', buffer: Buffer.from(m3u) });
  await tele(page);
  const channels = page.getByTestId('tv-channels').locator('.tv-ch');
  const video = page.getByTestId('video');

  await channels.nth(0).locator('.tv-ch-main').click();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 10_000 }).toBe(320);

  // Sin extensión: hls.js no la entiende y se reintenta como MPEG-TS
  await channels.nth(2).locator('.tv-ch-main').click();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 15_000 }).toBe(320);

  await channels.nth(1).locator('.tv-ch-main').click();
  await expect(page.locator('.player-overlay')).toContainText(/HEVC/, { timeout: 15_000 });
  await expect(page.getByTestId('tv-quick')).toContainText('En VLC casi siempre va');

  // Audio AC-3 (no lo decodifica el navegador): se reintenta solo con imagen
  await channels.nth(3).locator('.tv-ch-main').click();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 15_000 }).toBe(320);
  await expect(page.getByTestId('tv-noaudio')).toBeVisible();
  await expect(page.getByTestId('tv-quick')).toContainText('En VLC casi siempre va');
});

test('TV: mando: arranca solo, recargar, pantalla completa, silencio, flechas y número de canal', async ({ page }) => {
  await page.goto('/#/tv');
  await page.getByTestId('tv-url').fill('https://listas.example.org/mi-lista.m3u');
  await page.getByRole('button', { name: 'Añadir lista' }).click();
  await tele(page);
  const channels = page.getByTestId('tv-channels').locator('.tv-ch');
  await channels.nth(0).locator('.tv-ch-main').click();
  const video = page.getByTestId('video');
  // Arranca sin pulsar play (con sonido o, si el navegador no deja, en silencio)
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0), { timeout: 10_000 }).toBe(true);
  await expect(page.getByTestId('tv-osd')).toContainText('TV Uno');

  // Recargar vuelve a pedir la emisión
  let hits = 0;
  page.on('request', (r) => r.url().includes('canal-uno') && hits++);
  await page.getByTestId('tv-reload').click();
  await expect.poll(() => hits).toBeGreaterThan(0);

  // Pantalla completa de la tele entera (imagen + mando)
  await page.getByTestId('tv-fullscreen').click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.classList.contains('tv-set') ?? false)).toBe(true);
  await expect(page.getByRole('button', { name: 'Salir de pantalla completa' })).toBeVisible();
  await page.getByRole('button', { name: 'Salir de pantalla completa' }).click();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false);

  // Silencio
  const wasMuted = await video.evaluate((v: HTMLVideoElement) => v.muted);
  await page.getByTestId('tv-mute').click();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.muted)).toBe(!wasMuted);

  // Teclado: flecha abajo = siguiente; teclear «2» sintoniza el canal 2
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('ArrowDown');
  await expect(page.getByTestId('tv-led')).toHaveText('CH 002');
  await page.keyboard.press('1');
  await expect(page.getByTestId('tv-osd')).toContainText('CH 1__');
  await expect(page.getByTestId('tv-led')).toHaveText('CH 001', { timeout: 4000 });
});

test('TV: perfiles separados, que se recuerdan, y copia de seguridad', async ({ page }) => {
  await page.goto('/#/tv');
  await page.getByTestId('tv-url').fill('https://listas.example.org/mi-lista.m3u');
  await page.getByRole('button', { name: 'Añadir lista' }).click();
  await expect(msg(page)).toContainText('3 canales');

  // Copia de seguridad del perfil inicial
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar copia' }).click();
  const file = await (await download).path();
  const backup = JSON.parse(readFileSync(file, 'utf8'));
  expect(backup.app).toBe('tele90');
  expect(backup.lists).toHaveLength(1);

  // Perfil nuevo: empieza vacío
  await page.getByTestId('tv-profile').click();
  await page.getByLabel('Nombre del nuevo perfil').fill('Brasil');
  await page.getByRole('button', { name: 'Crear' }).click();
  await expect(page.getByTestId('tv-profile')).toContainText('Brasil');
  await expect(page.getByTestId('tv-lists-panel')).toHaveCount(0);

  // Se queda tras recargar
  await page.reload();
  await expect(page.getByTestId('tv-profile')).toContainText('Brasil');
  await expect(page.getByTestId('tv-lists-panel')).toHaveCount(0);

  // Restaurar la copia en este perfil
  await page.getByTestId('tv-backup-file').setInputFiles({ name: 'copia.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await expect(page.getByTestId('tv-notice')).toContainText('Copia restaurada en «Brasil»: 1 lista');
  await expect(page.getByTestId('tv-channels').locator('.tv-ch')).toHaveCount(3);

  // Volver al perfil inicial: sigue con su lista
  await page.getByTestId('tv-profile').click();
  await page.getByRole('menuitemradio', { name: 'Yo' }).click();
  await expect(page.getByTestId('tv-profile')).toContainText('Yo');
  await expect(page.getByTestId('tv-channels').locator('.tv-ch')).toHaveCount(3);
});

test('TV: canal de inicio por apartado: NFL y fútbol arrancan con el canal elegido de la lista', async ({ page }) => {
  await page.goto('/#/tv');
  await page.getByTestId('tv-url').fill('https://listas.example.org/mi-lista.m3u');
  await page.getByRole('button', { name: 'Añadir lista' }).click();
  await expect(msg(page)).toContainText('3 canales');
  await expect(page.getByTestId('tv-go-sections')).toBeVisible();

  // Desde el panel: «TV Uno» para todo el fútbol
  const panel = page.getByTestId('tv-sections');
  const futbol = panel.locator('[data-section="futbol"]');
  await futbol.getByRole('button', { name: 'Elegir' }).click();
  await futbol.getByTestId('tv-sec-search').fill('uno');
  await futbol.getByRole('button', { name: /TV Uno/ }).click();
  await expect(futbol).toContainText('TV Uno');
  await expect(panel.locator('[data-section="esp.1"]')).toContainText('Usa el de Fútbol: TV Uno');

  // Desde la tele: el canal que estás viendo, para la NFL
  await tele(page);
  await page.getByTestId('tv-channels').locator('.tv-ch').nth(1).locator('.tv-ch-main').click();
  await expect(page.getByTestId('tv-led')).toHaveText('CH 002');
  const nfl = page.getByTestId('tv-pin').locator('[data-section="nfl"]');
  await nfl.click();
  await expect(nfl).toHaveAttribute('aria-pressed', 'true');

  // Las teles de la NFL lo anuncian y la ficha arranca con ese canal
  await page.goto('/#/');
  const active = page.locator('.tv[data-active="true"]');
  await expect(active.getByTestId('tv-section-channel')).toContainText('TV Dos');
  await openActiveTv(page);
  await expect(page.getByTestId('match-page')).toBeVisible();
  await expect(page.getByTestId('section-channel')).toContainText('Tu canal de NFL');
  await expect(page.getByTestId('section-channel').locator('.source-btn')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('video')).toBeVisible();
  await expect(page.getByTestId('video')).toHaveJSProperty('currentSrc', 'https://tv.example.org/canal-dos.webm');

  // Fútbol: otro canal
  await page.goto('/#/futbol');
  await openActiveTv(page);
  await expect(page.getByTestId('section-channel')).toContainText('TV Uno');
  await expect(page.getByTestId('video')).toHaveJSProperty('currentSrc', 'https://tv.example.org/canal-uno.webm');

  // Quitar el de la NFL: vuelve a las fuentes del partido
  await page.goto('/#/tv');
  await page.getByTestId('tv-pin').locator('[data-section="nfl"]').click();
  await page.goto('/#/');
  await openActiveTv(page);
  await expect(page.getByTestId('match-page')).toBeVisible();
  await expect(page.getByTestId('section-channel')).toHaveCount(0);
});

test('TV: nube propia: se guarda sola, vuelve si el navegador lo borra y se recupera con el enlace en otro navegador', async ({ browser }) => {
  // Servidor de la nube simulado (en Hostinger es api/sync.php)
  const store = new Map<string, string>();
  let cookie: string | null = null;
  const nube = async (context: import('@playwright/test').BrowserContext, withCookie: boolean) => {
    await blockEspn(context);
    await context.route('https://listas.example.org/**', (r) => r.fulfill({ status: 200, contentType: 'audio/x-mpegurl', headers: { 'access-control-allow-origin': '*' }, body: M3U }));
    await context.route('**/api/sync.php**', async (r) => {
      const u = new URL(r.request().url());
      const json = (status: number, body: unknown) => r.fulfill({ status, contentType: 'application/json', body: typeof body === 'string' ? body : JSON.stringify(body) });
      if (u.searchParams.has('ping')) return json(200, { ok: true, code: withCookie ? cookie : null });
      const id = u.searchParams.get('id') ?? '';
      if (r.request().method() === 'POST') {
        const body = r.request().postData() ?? '';
        const lists = (JSON.parse(body).profiles as { data: { 'tv-lists'?: unknown[] } }[]).reduce((a, p) => a + (p.data['tv-lists']?.length ?? 0), 0);
        if (!lists && store.has(id)) return json(409, { error: 'vacío' });
        store.set(id, body);
        cookie = id;
        return json(200, { ok: true, savedAt: JSON.parse(body).savedAt });
      }
      if (!store.has(id)) return json(404, { error: 'no' });
      cookie = id;
      if (u.searchParams.has('meta')) return json(200, { savedAt: JSON.parse(store.get(id)!).savedAt });
      return json(200, store.get(id)!);
    });
  };
  const A = await browser.newContext();
  await nube(A, true);
  const page = await A.newPage();
  await page.goto('/#/tv');
  await page.getByTestId('tv-url').fill('https://listas.example.org/mi-lista.m3u');
  await page.getByRole('button', { name: 'Añadir lista' }).click();
  await expect(page.getByTestId('tv-cloud-status')).toContainText('Todo guardado', { timeout: 20_000 });
  const code = (await page.getByTestId('tv-cloud-code').textContent())!;
  expect(code).toMatch(/^t90-[a-z2-9]{4}(-[a-z2-9]{4}){3}$/);

  // El navegador borra todo (menos la cookie del servidor): al volver, la lista sigue ahí
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise((r) => {
      const d = indexedDB.deleteDatabase('tele90');
      d.onsuccess = d.onerror = d.onblocked = r;
    });
  });
  await page.reload();
  await expect(page.getByTestId('tv-channels').locator('.tv-ch')).toHaveCount(3, { timeout: 20_000 });

  // Otro navegador, con el enlace de la nube
  const B = await browser.newContext();
  await nube(B, false);
  const other = await B.newPage();
  await other.goto(`/#/tv/nube/${code}`);
  await expect(other.getByTestId('tv-cloud-status')).toContainText('Listo', { timeout: 20_000 });
  await other.getByTestId('tv-tab-tele').click();
  await expect(other.getByTestId('tv-channels').locator('.tv-ch')).toHaveCount(3);
  await A.close();
  await B.close();
});

test('TV: canales de repuesto: si el canal se cae, salta solo al repuesto', async ({ page, context }) => {
  // TV Uno está caído; TV Dos funciona
  await context.route('https://tv.example.org/canal-uno.webm', (r) => r.fulfill({ status: 404, body: 'no' }));
  await page.goto('/#/tv');
  await page.getByTestId('tv-url').fill('https://listas.example.org/mi-lista.m3u');
  await page.getByRole('button', { name: 'Añadir lista' }).click();
  await page.getByRole('button', { name: 'Ver canales' }).click();
  // Sintonizar TV Dos y volver a TV Uno para ponerle repuesto
  const channels = page.getByTestId('tv-channels').locator('.tv-ch');
  await channels.nth(1).locator('.tv-ch-main').click();
  await channels.nth(0).locator('.tv-ch-main').click();
  const spares = page.getByTestId('tv-spares');
  await spares.getByTestId('tv-spares-add').click();
  await spares.getByTestId('tv-spare-search').fill('dos');
  await spares.getByRole('button', { name: /TV Dos/ }).click();
  await expect(spares.locator('.tv-spare-list li')).toHaveCount(1);
  // Recargar el canal: falla y entra el repuesto
  await page.getByTestId('tv-reload').click();
  await expect(page.getByTestId('tv-spare-badge')).toContainText('probando el repuesto 1, TV Dos', { timeout: 15_000 });
  await expect(page.getByTestId('video')).toHaveJSProperty('currentSrc', 'https://tv.example.org/canal-dos.webm');
  await expect(spares.locator('.tv-spare-list li[data-on]')).toHaveCount(1);
  // Se guarda: tras recargar la página sigue ahí
  await page.reload();
  await expect(page.getByTestId('tv-spares').locator('.tv-spare-list li')).toHaveCount(1);
});

test('TV: una lista enorme se pinta por tandas y la búsqueda la recorre entera', async ({ page, context }) => {
  const big = '#EXTM3U\n' + Array.from({ length: 3000 }, (_, i) => `#EXTINF:-1 group-title="News",Canal ${i + 1}\nhttps://tv.example.org/c${i}.webm`).join('\n');
  await context.route('https://enorme.example.org/**', (r) => r.fulfill({ status: 200, contentType: 'audio/x-mpegurl', headers: { 'access-control-allow-origin': '*' }, body: big }));
  await page.goto('/#/tv');
  await page.getByTestId('tv-url').fill('https://enorme.example.org/lista.m3u');
  await page.getByRole('button', { name: 'Añadir lista' }).click();
  await page.getByRole('button', { name: 'Ver canales' }).click();
  const rows = page.getByTestId('tv-channels').locator('.tv-ch');
  await expect(rows.first()).toBeVisible();
  // No se pintan los 3000 de golpe
  expect(await rows.count()).toBeLessThanOrEqual(200);
  // Al bajar por la guía llegan más
  const before = await rows.count();
  await page.getByTestId('tv-more').scrollIntoViewIfNeeded();
  await expect.poll(() => rows.count()).toBeGreaterThan(before);
  // La búsqueda encuentra uno del final
  await page.getByTestId('tv-search').fill('Canal 2999');
  await expect(rows).toHaveCount(1);
  await rows.first().locator('.tv-ch-main').click();
  await expect(page.getByTestId('tv-led')).toHaveText('CH 2999');
});
