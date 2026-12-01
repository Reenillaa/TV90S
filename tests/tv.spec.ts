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
  await expect(page.locator('.panel', { hasText: 'Tus listas' })).toContainText('1 van por http');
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
