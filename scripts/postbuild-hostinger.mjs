// Completa dist/ para Hostinger: .htaccess del subdominio y version.json para verificar la subida.
import { copyFileSync, writeFileSync, readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

copyFileSync('deploy/hostinger/.htaccess', 'dist/.htaccess');
let commit = 'sin-git';
try {
  commit = execSync('git rev-parse --short HEAD').toString().trim();
} catch {
  /* sin git */
}
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const info = { app: 'tele90', version, commit, builtAt: new Date().toISOString(), base: '/' };
writeFileSync('dist/version.json', JSON.stringify(info, null, 2));
console.log(`dist/ listo para Hostinger (${version}, ${commit}). Sube el CONTENIDO de dist/ a la carpeta del subdominio.`);
