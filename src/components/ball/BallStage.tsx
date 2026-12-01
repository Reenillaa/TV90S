import { useEffect, useRef, useState, type RefObject } from 'react';
import { hasWebGL } from '../../lib/env';
import type { Sport } from '../../lib/types';
import type { BallScene } from './ballScene';

const BASE = import.meta.env.BASE_URL;

/**
 * Balón protagonista. Siempre hay una imagen estática; el 3D se carga después,
 * solo con WebGL y sin «movimiento reducido». La agenda nunca espera al 3D.
 */
export function BallStage({ sport, reduced, heroRef }: { sport: Sport; reduced: boolean; heroRef: RefObject<HTMLElement | null> }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<BallScene | null>(null);
  const sportRef = useRef(sport);
  sportRef.current = sport;
  // pending: esperando al 3D (no se enseña nada para que no salte de un balón a otro)
  const [mode, setMode] = useState<'pending' | 'static' | '3d'>(() => (reduced || !hasWebGL() ? 'static' : 'pending'));

  // Parallax ligado al scroll nativo (sin secuestrar la rueda ni el gesto).
  useEffect(() => {
    // --p solo en lo que se mueve (balón y rayos): ponerlo en toda la portada obliga a recalcular sus estilos
    const targets = () => [stageRef.current, heroRef.current?.querySelector<HTMLElement>('.hero-beams')].filter(Boolean) as HTMLElement[];
    if (reduced) {
      targets().forEach((el) => el.style.setProperty('--p', '0'));
      return;
    }
    let raf = 0;
    let lastP = -1;
    const update = () => {
      raf = 0;
      const p = Math.round(Math.min(1, Math.max(0, window.scrollY / 520)) * 1000) / 1000;
      if (p === lastP) return;
      lastP = p;
      targets().forEach((el) => el.style.setProperty('--p', String(p)));
      sceneRef.current?.setProgress(p);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    addEventListener('scroll', onScroll, { passive: true });
    return () => {
      removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [reduced, heroRef]);

  // Carga diferida del 3D.
  useEffect(() => {
    if (reduced || !hasWebGL()) {
      setMode('static');
      return;
    }
    let cancelled = false;
    // Si el 3D tarda, entra el balón dibujado (con su animación) y el 3D ya no lo sustituye de golpe
    const fallback = window.setTimeout(() => !cancelled && setMode((m) => (m === 'pending' ? 'static' : m)), 1800);
    let scene: BallScene | null = null;
    const canvas = canvasRef.current!;
    const start = () => {
      import('./ballScene')
        .then(({ createBallScene }) => {
          if (cancelled) return;
          scene = createBallScene(canvas, sportRef.current, () => !cancelled && setMode((m) => (m === 'pending' ? '3d' : m)));
          sceneRef.current = scene;
          scene.setProgress(Math.min(1, Math.max(0, window.scrollY / 520)));
        })
        .catch(() => setMode('static'));
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (h: number) => void };
    const hasIdle = typeof w.requestIdleCallback === 'function';
    const handle = hasIdle ? w.requestIdleCallback!(start, { timeout: 1200 }) : window.setTimeout(start, 300);

    const onLost = (e: Event) => {
      e.preventDefault();
      setMode('static');
    };
    canvas.addEventListener('webglcontextlost', onLost);

    const ro = new ResizeObserver(() => scene?.resize());
    ro.observe(canvas);
    const io = new IntersectionObserver(([entry]) => scene?.setVisible(entry.isIntersecting), { rootMargin: '80px' });
    io.observe(canvas);

    const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
    const onMove = (e: PointerEvent) => scene?.setPointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    if (fine) addEventListener('pointermove', onMove, { passive: true });

    return () => {
      cancelled = true;
      clearTimeout(fallback);
      if (hasIdle) w.cancelIdleCallback?.(handle);
      else clearTimeout(handle);
      canvas.removeEventListener('webglcontextlost', onLost);
      removeEventListener('pointermove', onMove);
      ro.disconnect();
      io.disconnect();
      scene?.dispose();
      sceneRef.current = null;
      setMode('pending');
    };
  }, [reduced]);

  useEffect(() => {
    sceneRef.current?.setSport(sport);
  }, [sport]);

  return (
    <div className="ball-stage" ref={stageRef} data-mode={mode} data-sport={sport} data-testid="ball-stage">
      <span className="ball-glow" aria-hidden="true" />
      <span className="ball-ring" key={`${mode}-${sport}`} aria-hidden="true" />
      <img src={`${BASE}balls/nfl.svg`} alt="" data-active={sport === 'nfl'} width={400} height={344} decoding="async" />
      <img src={`${BASE}balls/futbol.svg`} alt="" data-active={sport === 'futbol'} width={400} height={344} decoding="async" />
      <canvas ref={canvasRef} aria-hidden="true" />
    </div>
  );
}
