import type { SourceKind } from '../lib/types';
import { checkUrl, domainOf } from '../lib/url';

export interface SourceDraft {
  provider: string;
  url: string;
  kind: SourceKind;
  lang: string;
}

export const emptySource = (): SourceDraft => ({ provider: '', url: '', kind: 'external', lang: 'es' });

export function validateSource(d: SourceDraft): string | null {
  if (!d.url.trim()) return null;
  const c = checkUrl(d.url);
  if (!c.ok) return c.reason;
  if (!d.provider.trim()) return 'Indica el nombre del proveedor.';
  return null;
}

export function SourceFields({ value, onChange, idPrefix }: { value: SourceDraft; onChange: (v: SourceDraft) => void; idPrefix: string }) {
  const set = (patch: Partial<SourceDraft>) => onChange({ ...value, ...patch });
  const check = value.url.trim() ? checkUrl(value.url) : null;
  return (
    <div className="form-grid">
      <label className="field">
        Proveedor
        <input id={`${idPrefix}-provider`} value={value.provider} maxLength={60} onChange={(e) => set({ provider: e.target.value })} placeholder="Nombre del canal o servicio" />
      </label>
      <label className="field">
        Tipo de fuente
        <select id={`${idPrefix}-kind`} value={value.kind} onChange={(e) => set({ kind: e.target.value as SourceKind })}>
          <option value="external">Página externa (se abre en el proveedor)</option>
          <option value="embed">Embed oficial (URL de incrustación)</option>
          <option value="video">Vídeo directo autorizado (MP4, WebM o HLS)</option>
        </select>
      </label>
      <label className="field full">
        Dirección (https)
        <input id={`${idPrefix}-url`} value={value.url} inputMode="url" autoComplete="off" spellCheck={false} onChange={(e) => set({ url: e.target.value })} placeholder="https://" />
        <span className="hint">
          {check && check.ok ? `Dominio: ${domainOf(check.url)}` : 'Las páginas de terceros, como ntv.st, se añaden como «Página externa».'}
        </span>
      </label>
      <label className="field">
        Idioma
        <select id={`${idPrefix}-lang`} value={value.lang} onChange={(e) => set({ lang: e.target.value })}>
          <option value="es">Español</option>
          <option value="en">Inglés</option>
          <option value="ca">Catalán</option>
          <option value="pt">Portugués</option>
          <option value="">No se sabe</option>
        </select>
      </label>
    </div>
  );
}
