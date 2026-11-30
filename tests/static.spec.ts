import { expect, test } from '@playwright/test';
import { blockEspn } from './espn';

// Estas pruebas usan la demo: sin datos en tiempo real.
test.beforeEach(async ({ context }) => {
  await blockEspn(context);
});

// Navegador sin WebGL y con «reducir movimiento»: se usa la imagen estática del balón.
test.use({ reducedMotion: 'reduce', launchOptions: { args: ['--disable-webgl', '--disable-3d-apis'] } });

test('sin WebGL ni animaciones: balón estático, agenda y reproductor funcionan', async ({ page }) => {
  await page.goto('/');
  const stage = page.getByTestId('ball-stage');
  await expect(stage).toHaveAttribute('data-mode', 'static');
  await expect(stage.locator('img[data-active="true"]')).toBeVisible();
  await page.getByTestId('agenda-live').locator('.agenda-open').first().click();
  await expect(page.getByTestId('video')).toBeVisible();
  await expect(page.locator('.player-chin .state')).toContainText(/Lista para reproducir|Reproducción confirmada/);
});
