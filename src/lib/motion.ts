/**
 * Movimiento de toda la app, en un solo sitio y sin tirones:
 * - Nada de variables CSS en <html> por fotograma (obligaría a recalcular los estilos
 *   de toda la página). El foco de luz y el fondo son capas fijas propias que se
 *   mueven con `transform` (las mueve la tarjeta gráfica, sin repintar).
 * - Inclinación 3D de tarjetas y botones «magnéticos»: se lee y se escribe una vez
 *   por fotograma (requestAnimationFrame) y solo en el elemento bajo el puntero.
 * - Secciones que entran al aparecer: se buscan poco después de cada cambio de pantalla.
 * Con «reducir movimiento» no se activa nada.
 */
import { useEffect } from 'react';

const TILT = '.team-tile, .scn-card, .fav-card, .menu-tile, .cal-match, .seed-card, .tv-sec-row, .cup-card, .tv[data-active="true"]';
const MAGNET = '.cta, .round-btn, .menu-btn';
const REVEAL =
  '.section:not(.gallery), .scenarios, .races, .divisions, .picture, .cal-day, .fav-strip, .team-grid, .tv-sections, .st-table.league, .zones-legend, .highlights, .sources, .facts, .cal-grid, .tv-full, .cup-round';

export function useMotion(reduced: boolean) {
  useEffect(() => {
    const root = document.documentElement;
    if (reduced) {
      root.removeAttribute('data-motion');
      return;
    }
    root.setAttribute('data-motion', '');
    const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;

    // Capas fijas: fondo con brillo y foco de luz que sigue al ratón
    const spot = document.createElement('div');
    spot.className = 'fx-spot';
    spot.setAttribute('aria-hidden', 'true');
    if (finePointer) document.body.prepend(spot);

    /* Puntero: se guarda el último evento y se procesa en el siguiente fotograma */
    let frame = 0;
    let last: PointerEvent | null = null;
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
      magnet.style.removeProperty('translate');
      magnet = null;
    };
    const tick = () => {
      frame = 0;
      const e = last;
      if (!e) return;
      spot.style.transform = `translate3d(${e.clientX - 260}px, ${e.clientY - 260}px, 0)`;
      const t = e.target as Element | null;
      const el = t?.closest?.<HTMLElement>(TILT) ?? null;
      if (el !== tilted) untilt();
      const m = t?.closest?.<HTMLElement>(MAGNET) ?? null;
      if (m !== magnet) unmagnet();
      // Primero se lee (medidas) y después se escribe: sin forzar maquetaciones de más
      const r = el?.getBoundingClientRect();
      const rm = m?.getBoundingClientRect();
      if (el && r) {
        const x = (e.clientX - r.left) / r.width;
        const y = (e.clientY - r.top) / r.height;
        const max = el.classList.contains('tv') ? 7 : 9;
        if (!tilted) el.setAttribute('data-tilting', '');
        el.style.setProperty('--rx', `${((0.5 - y) * max).toFixed(1)}deg`);
        el.style.setProperty('--ry', `${((x - 0.5) * max).toFixed(1)}deg`);
        el.style.setProperty('--gx', `${(x * 100).toFixed(0)}%`);
        el.style.setProperty('--gy', `${(y * 100).toFixed(0)}%`);
        tilted = el;
      }
      if (m && rm) {
        m.style.translate = `${((e.clientX - (rm.left + rm.width / 2)) * 0.22).toFixed(1)}px ${((e.clientY - (rm.top + rm.height / 2)) * 0.3).toFixed(1)}px`;
        magnet = m;
      }
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || !finePointer) return;
      last = e;
      if (!frame) frame = requestAnimationFrame(tick);
    };
    const onLeave = () => {
      last = null;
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
      const main = document.getElementById('contenido');
      if (!main) return;
      const h = innerHeight * 0.92;
      main.querySelectorAll<HTMLElement>(REVEAL).forEach((el) => {
        if (el.hasAttribute('data-rv')) return;
        el.setAttribute('data-rv', '');
        // Lo que ya está a la vista no se esconde
        if (el.getBoundingClientRect().top < h) el.setAttribute('data-in', '');
        else io.observe(el);
      });
    };
    scan();
    // Solo cambios de primer nivel en <main> o de pantalla (no cada fila de una lista)
    let pending = 0;
    const later = () => {
      clearTimeout(pending);
      pending = window.setTimeout(scan, 120);
    };
    const mo = new MutationObserver(later);
    const watch = () => {
      mo.disconnect();
      const main = document.getElementById('contenido');
      if (main) mo.observe(main, { childList: true });
      mo.observe(document.getElementById('root') ?? document.body, { childList: true });
      later();
    };
    watch();
    const onHash = () => setTimeout(watch, 60);
    addEventListener('hashchange', onHash);

    return () => {
      removeEventListener('pointermove', onMove);
      removeEventListener('hashchange', onHash);
      document.removeEventListener('pointerleave', onLeave);
      io.disconnect();
      mo.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(pending);
      onLeave();
      spot.remove();
      document.querySelectorAll('[data-rv]').forEach((el) => el.setAttribute('data-in', ''));
    };
  }, [reduced]);
}
