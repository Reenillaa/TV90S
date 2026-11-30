import { defineConfig, devices } from '@playwright/test';

// Dos servidores: build para la raíz de un subdominio (Hostinger) y build bajo /TV90S/ (GitHub Pages).
export default defineConfig({
  testDir: 'tests',
  timeout: 45_000,
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173/',
    trace: 'off',
  },
  webServer: [
    {
      command: 'npx vite build --outDir dist-test-root --emptyOutDir && npx vite preview --outDir dist-test-root --port 4173 --strictPort',
      port: 4173,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: 'npx vite build --mode pages --outDir dist-test-pages --emptyOutDir && npx vite preview --mode pages --outDir dist-test-pages --port 4174 --strictPort',
      port: 4174,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'movil', use: { ...devices['Pixel 7'] } },
  ],
});
