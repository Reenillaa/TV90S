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
  await context.route('https://iptv-org.github.io/**', (r) => r.fulfill({ status: 200, contentType: 'audio/x-mpegurl', headers: { 'access-control-allow-origin': '*' }, body: M3U }));
  await context.route('https://tv.example.org/**', (r) => r.fulfill({ status: 200, contentType: 'video/webm', headers: { 'access-control-allow-origin': '*' }, body: webm }));
  await context.route('https://i.example.org/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: png }));
});

test('TV: añadir canales de Brasil, sintonizar, zapping, buscar y favoritos', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('tv-link').click();
  await expect(page.getByTestId('tv-page')).toBeVisible();
  await page.getByTestId('tv-brazil').click();

  const channels = page.getByTestId('tv-channels').locator('.tv-ch');
  await expect(channels).toHaveCount(2);
  await expect(page.locator('.panel', { hasText: 'Tus listas' })).toContainText('1 descartados por ir sin https');
  await expect(channels.first()).toContainText('TV Uno');
  await expect(channels.first()).toContainText('Noticias, 720p');

  await channels.first().locator('.tv-ch-main').click();
  await expect(page.getByTestId('tv-led')).toHaveText('CH 001');
  await expect(page.getByTestId('video')).toBeVisible();
  await page.getByTestId('tv-next').click();
  await expect(page.getByTestId('tv-led')).toHaveText('CH 002');
  await expect(page.locator('.tv-current')).toContainText('TV Dos');

  await page.getByTestId('tv-search').fill('uno');
  await expect(channels).toHaveCount(1);
  await channels.first().getByRole('button', { name: 'Añadir TV Uno a favoritos' }).click();
  await page.getByTestId('tv-search').fill('');
  await page.getByRole('button', { name: 'Favoritos', exact: true }).click();
  await expect(channels).toHaveCount(1);

  // Se recuerda la lista y el último canal
  await page.reload();
  await expect(page.getByTestId('tv-led')).toHaveText('CH 002');
  await expect(page.getByRole('button', { name: 'Añadir canales de Brasil' })).toHaveCount(0);
});

test('TV: una dirección que no es una lista M3U se rechaza con un aviso', async ({ page, context }) => {
  await context.route('https://no-es-lista.example.org/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', headers: { 'access-control-allow-origin': '*' }, body: '<html>hola</html>' }));
  await page.goto('/#/tv');
  await page.getByTestId('tv-url').fill('https://no-es-lista.example.org/lista');
  await page.getByRole('button', { name: 'Añadir lista' }).click();
  await expect(page.locator('.tv-add [role=alert]')).toContainText('no parece una lista M3U');
});
