/**
 * Movimiento de toda la app, en un solo sitio:
 * - Parallax: `--scroll` (px) y `--px`/`--py` (0–1, posición del ratón) en <html>.
 * - Inclinación 3D con reflejo de luz en tarjetas al pasar el ratón (`data-tilting`).
 * - Botones «magnéticos» que se acercan un poco al puntero.
 * - Secciones que entran al aparecer en pantalla (`data-rv` → `data-in`).
 * Con «reducir movimiento» no se activa nada.
 */
import { useEffect } from 'react';

const TILT = '.team-tile, .scn-card, .fav-card, .menu-tile, .cal-match, .seed-card, .tv-sec-row, .cup-card, .tv[data-active="true"]';
const MAGNET = '.cta, .round-btn, .menu-btn';
const REVEAL =
  '.section, .scenarios, .races, .divisions, .picture, .cal-day, .fav-strip, .team-grid, .tv-sections, .st-table.league, .zones-legend, .highlights, .sources, .facts, .cal-grid, .tv-full, .cup-round';

export function useMotion(reduced: boolean) {
  useEffect(() => {
    const root = document.documentElement;
    if (reduced) {
      root.removeAttribute('data-motion');
      return;
    }
    root.setAttribute('data-motion', '');
    const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;

    /* Scroll y ratón → variables CSS (una vez por fotograma) */
    let frame = 0;
    let px = 0.5;
    let py = 0.3;
    const paint = () => {
      frame = 0;
      root.style.setProperty('--scroll', String(Math.round(scrollY)));
      root.style.setProperty('--px', px.toFixed(3));
      root.style.setProperty('--py', py.toFixed(3));
    };
    const queue = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    paint();
    addEventListener('scroll', queue, { passive: true });

    /* Inclinación y botones magnéticos */
    let tilted: HTMLElement | null = null;
    let magnet: HTMLElement | null = null;
    const untilt = () => {
      if (!tilted) return;
      tilted.removeAttribute('data-tilting');
      tilted.style.removeProperty('--rx');
      tilted.style.removeProperty('--ry');
      tilted = null;
    };
    const unmagnet = () => {
      if (!magnet) return;
      magnet.style.removeProperty('--mgx');
      magnet.style.removeProperty('--mgy');
      magnet = null;
    };
    const onMove = (e: PointerEvent) => {
      px = e.clientX / innerWidth;
      py = e.clientY / innerHeight;
      queue();
      if (!finePointer || e.pointerType !== 'mouse') return;
      const t = e.target as Element | null;
      const el = t?.closest<HTMLElement>(TILT) ?? null;
      if (el !== tilted) untilt();
      if (el) {
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width;
        const y = (e.clientY - r.top) / r.height;
        const max = el.classList.contains('tv') ? 7 : 9;
        el.setAttribute('data-tilting', '');
        el.style.setProperty('--rx', `${((0.5 - y) * max).toFixed(2)}deg`);
        el.style.setProperty('--ry', `${((x - 0.5) * max).toFixed(2)}deg`);
        el.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`);
        el.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
        tilted = el;
      }
      const m = t?.closest<HTMLElement>(MAGNET) ?? null;
      if (m !== magnet) unmagnet();
      if (m) {
        const r = m.getBoundingClientRect();
        m.style.setProperty('--mgx', `${((e.clientX - (r.left + r.width / 2)) * 0.22).toFixed(1)}px`);
        m.style.setProperty('--mgy', `${((e.clientY - (r.top + r.height / 2)) * 0.3).toFixed(1)}px`);
        magnet = m;
      }
    };
    const onLeave = () => {
      untilt();
      unmagnet();
    };
    addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);

    /* Secciones que entran al aparecer */
    const io = new IntersectionObserver(
      (list) => {
        for (const it of list)
          if (it.isIntersecting) {
            it.target.setAttribute('data-in', '');
            io.unobserve(it.target);
          }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.05 },
    );
    const scan = () => {
      document.querySelectorAll<HTMLElement>(REVEAL).forEach((el) => {
        if (el.hasAttribute('data-rv')) return;
        el.setAttribute('data-rv', '');
        // Lo que ya está a la vista no se esconde
        if (el.getBoundingClientRect().top < innerHeight * 0.92) el.setAttribute('data-in', '');
        else io.observe(el);
      });
    };
    scan();
    let pending = 0;
    const mo = new MutationObserver(() => {
      if (!pending) pending = requestAnimationFrame(() => ((pending = 0), scan()));
    });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      removeEventListener('scroll', queue);
      removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
      io.disconnect();
      mo.disconnect();
      cancelAnimationFrame(frame);
      cancelAnimationFrame(pending);
      onLeave();
      document.querySelectorAll('[data-rv]').forEach((el) => el.setAttribute('data-in', ''));
    };
  }, [reduced]);
}
