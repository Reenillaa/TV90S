import { useEffect, useRef } from 'react';
import type { PlaybackState, Source } from '../lib/types';
import { domainOf, isYouTubeEmbed, resolveAppUrl } from '../lib/url';
import { StateLine } from './bits';
import { IconAlert, IconExternal, IconOffline, IconRetry, IconRight } from './icons';

interface Props {
  source: Source | null;
  state: PlaybackState | undefined;
  online: boolean;
  attempt: number;
  hasAlternative: boolean;
  onState: (s: PlaybackState) => void;
  onTryNext: () => void;
  onRetry: () => void;
  /** Textos para otros contextos (por ejemplo, la tele: «Siguiente canal»). */
  labels?: { next?: string; empty?: string; noAlternative?: string };
  /** Arrancar solo al elegir la fuente (si el navegador no deja con sonido, en silencio). */
  autoPlay?: boolean;
  /** Controles propios del navegador (la tele usa los suyos). */
  nativeControls?: boolean;
}

/** Clasifica un fallo de vídeo. Una respuesta 200 no confirma que haya vídeo reproducible. */
async function classify(url: string, code?: number): Promise<PlaybackState> {
  if (!navigator.onLine) return { kind: 'error', cause: 'network', detail: 'Sin conexión a internet.' };
  if (code === 3) return { kind: 'error', cause: 'compat', detail: 'El navegador no puede decodificar este vídeo.' };
  try {
    const res = await fetch(url, { method: 'GET', headers: { Range: 'bytes=0-1' }, mode: 'cors', credentials: 'omit', cache: 'no-store' });
    res.body?.cancel().catch(() => undefined);
    const type = res.headers.get('content-type') ?? '';
    if (res.status === 401 || res.status === 403) return { kind: 'error', cause: 'access', detail: `El proveedor deniega el acceso (HTTP ${res.status}). Puede requerir suscripción o estar limitado por región.` };
    if (res.status === 451) return { kind: 'error', cause: 'access', detail: 'Contenido no disponible en tu región (HTTP 451).' };
    if (res.status === 404 || res.status === 410) return { kind: 'error', cause: 'network', detail: `El servidor no encuentra el vídeo (HTTP ${res.status}).` };
    if (res.status >= 500) return { kind: 'error', cause: 'network', detail: `El servidor del proveedor falló (HTTP ${res.status}).` };
    if (res.ok && /text\/html/i.test(type)) return { kind: 'error', cause: 'compat', detail: 'La dirección devuelve una página web, no un vídeo. Prueba a añadirla como página externa.' };
    if (res.ok) {
      if (code === 2) return { kind: 'error', cause: 'network', detail: 'La descarga del vídeo se interrumpió.' };
      return { kind: 'error', cause: 'compat', detail: 'El servidor responde, pero este navegador no puede reproducir el formato.' };
    }
  } catch {
    if (code === 2) return { kind: 'error', cause: 'network', detail: 'La descarga del vídeo se interrumpió.' };
  }
  return { kind: 'error', cause: 'unknown' };
}

function VideoSource({ source, attempt, onState, autoPlay = false, nativeControls = true }: { source: Source; attempt: number; onState: (s: PlaybackState) => void; autoPlay?: boolean; nativeControls?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const cb = useRef(onState);
  cb.current = onState;

  useEffect(() => {
    const video = ref.current!;
    const url = resolveAppUrl(source.url);
    let alive = true;
    let failed = false;
    let hls: { destroy(): void } | null = null;
    let ts: { destroy(): void; unload(): void; detachMediaElement(): void } | null = null;
    const set = (s: PlaybackState) => alive && cb.current(s);
    const fail = async (code?: number) => {
      if (failed) return;
      failed = true;
      set(await classify(url, code));
    };
    set({ kind: 'loading' });

    /** Reproduce; si el navegador no deja con sonido, prueba en silencio. */
    const kick = () => {
      if (!autoPlay || !alive) return;
      const r = video.play();
      r?.catch((e: DOMException) => {
        if (!alive || e?.name !== 'NotAllowedError') return;
        video.muted = true;
        video.dispatchEvent(new Event('tele90:muted-autoplay'));
        video.play().catch(() => undefined);
      });
    };
    const onMeta = () => {
      if (failed) return;
      set({ kind: 'ready' });
      kick();
    };
    let playingSeen = false;
    const onPlaying = () => {
      playingSeen = true;
    };
    const onTime = () => {
      if (playingSeen && video.currentTime > 0 && !failed) set({ kind: 'playing' });
    };
    // En modo MPEG-TS los errores los da mpegts.js; los del <video> son rebotes al cambiar de motor
    let tsMode = false;
    const onError = () => {
      if (tsMode) return;
      // HLS nativo (Safari, Chrome reciente) con algo que no es HLS: probar como MPEG-TS
      if (source.tryTs && !failed) {
        startTs();
        return;
      }
      fail(video.error?.code);
    };
    video.addEventListener('loadedmetadata', onMeta);
    video.addEventListener('playing', onPlaying);
    video.addEventListener('timeupdate', onTime);
    video.addEventListener('error', onError);

    /** MPEG-TS en directo (lo habitual en listas IPTV con output=mpegts), con mpegts.js. */
    let noAudio = false;
    const startTs = () => {
      tsMode = true;
      return import('mpegts.js')
        .then(({ default: mpegts }) => {
          if (!alive) return;
          if (!mpegts.isSupported()) {
            failed = true;
            set({ kind: 'error', cause: 'compat', detail: 'Este navegador no puede reproducir emisiones MPEG-TS. Ábrela en VLC.' });
            return;
          }
          const p = mpegts.createPlayer({ type: 'mpegts', isLive: true, url, hasAudio: noAudio ? false : undefined } as Parameters<typeof mpegts.createPlayer>[0], { enableWorker: true, liveBufferLatencyChasing: true, lazyLoad: false });
          ts = p;
          let codec = '';
          p.on(mpegts.Events.MEDIA_INFO, (info: { videoCodec?: string; mimeType?: string }) => {
            codec = `${info?.videoCodec ?? ''} ${info?.mimeType ?? ''}`;
          });
          p.on(mpegts.Events.ERROR, (type: string, detail: string, info?: { code?: number; msg?: string }) => {
            if (failed) return;
            // Un audio que el navegador no entiende (AC-3…) tumba toda la emisión: reintentar solo con imagen
            if (type === mpegts.ErrorTypes.MEDIA_ERROR && !noAudio && !/hvc1|hev1|hevc/i.test(codec)) {
              noAudio = true;
              try {
                p.unload();
                p.detachMediaElement();
                p.destroy();
              } catch {
                /* ya destruido */
              }
              ts = null;
              video.dispatchEvent(new Event('tele90:no-audio'));
              startTs();
              return;
            }
            failed = true;
            const code = info?.code;
            if (type === mpegts.ErrorTypes.NETWORK_ERROR) {
              if (code === 401 || code === 403) set({ kind: 'error', cause: 'access', detail: `El proveedor deniega el acceso (HTTP ${code}). Puede que la cuenta haya caducado o tenga las conexiones ocupadas.` });
              else if (code && code >= 400) set({ kind: 'error', cause: 'network', detail: `La emisión respondió HTTP ${code}.` });
              else set({ kind: 'error', cause: 'network', detail: 'El servidor no deja que una web lea esta emisión (CORS) o no responde. Ábrela en VLC.' });
            } else if (/hvc1|hev1|hevc/i.test(codec) || detail === mpegts.ErrorDetails.MEDIA_CODEC_UNSUPPORTED || detail === mpegts.ErrorDetails.MEDIA_FORMAT_UNSUPPORTED) {
              set({ kind: 'error', cause: 'compat', detail: 'Este canal usa un formato de vídeo o audio que el navegador no decodifica (por ejemplo HEVC o AC-3). En VLC se ve.' });
            } else set({ kind: 'error', cause: 'compat', detail: 'El navegador no pudo decodificar esta emisión (suele ser vídeo HEVC/H.265 o audio AC-3). En VLC se ve.' });
          });
          p.attachMediaElement(video);
          p.load();
          kick();
        })
        .catch(() => set({ kind: 'error', cause: 'network', detail: 'No se pudo cargar el reproductor MPEG-TS.' }));
    };

    const isTs = source.format === 'ts' || /\.ts(\?|$)/i.test(url);
    const isHls = !isTs && (source.format === 'hls' || /\.m3u8(\?|$)/i.test(url));
    if (isTs) {
      startTs();
    } else if (isHls && !video.canPlayType('application/vnd.apple.mpegurl')) {
      import('hls.js')
        .then(({ default: Hls }) => {
          if (!alive) return;
          if (!Hls.isSupported()) {
            failed = true;
            set({ kind: 'error', cause: 'compat', detail: 'Este navegador no admite HLS.' });
            return;
          }
          const h = new Hls({ enableWorker: true, lowLatencyMode: true, manifestLoadingTimeOut: 8000 });
          hls = h;
          let recovered = false;
          h.on(Hls.Events.ERROR, (_e, data) => {
            if (!data.fatal) return;
            // Sin extensión clara: si no era una lista HLS, probablemente sea MPEG-TS directo
            if (source.tryTs && (data.details === Hls.ErrorDetails.MANIFEST_PARSING_ERROR || data.details === Hls.ErrorDetails.MANIFEST_LOAD_TIMEOUT)) {
              h.destroy();
              hls = null;
              startTs();
              return;
            }
            if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recovered) {
              recovered = true;
              h.recoverMediaError();
              return;
            }
            const code = (data.response as { code?: number } | undefined)?.code;
            failed = true;
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
              if (code === 401 || code === 403) set({ kind: 'error', cause: 'access', detail: `El proveedor deniega el acceso (HTTP ${code}). Puede requerir suscripción o estar limitado por región.` });
              else if (code === 451) set({ kind: 'error', cause: 'access', detail: 'Contenido no disponible en tu región (HTTP 451).' });
              else set({ kind: 'error', cause: 'network', detail: code ? `La lista HLS respondió HTTP ${code}.` : 'No se pudo descargar la lista HLS (red o CORS).' });
            } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
              set({ kind: 'error', cause: 'compat', detail: 'Este navegador no puede decodificar el vídeo de esta emisión.' });
            } else set({ kind: 'error', cause: 'unknown' });
          });
          h.loadSource(url);
          h.attachMedia(video);
        })
        .catch(() => set({ kind: 'error', cause: 'network', detail: 'No se pudo cargar el reproductor HLS.' }));
    } else {
      video.src = url;
      video.load();
    }

    // Se oye pero no se ve: vídeo en un códec que el navegador no decodifica (HEVC…)
    const noPicture = window.setTimeout(() => {
      if (!failed && playingSeen && video.videoWidth === 0 && source.tryTs !== undefined) {
        failed = true;
        set({ kind: 'error', cause: 'compat', detail: 'Se recibe la emisión pero sin imagen: el vídeo va en un formato (como HEVC/H.265) que este navegador no decodifica. En VLC se ve.' });
      }
    }, 6000);

    return () => {
      alive = false;
      video.removeEventListener('loadedmetadata', onMeta);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('timeupdate', onTime);
      video.removeEventListener('error', onError);
      hls?.destroy();
      clearTimeout(noPicture);
      if (ts) {
        try {
          ts.unload();
          ts.detachMediaElement();
          ts.destroy();
        } catch {
          /* ya destruido */
        }
      }
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [source.url, source.format, attempt]);

  return <video ref={ref} controls={nativeControls} playsInline preload={autoPlay ? 'auto' : 'metadata'} data-testid="video" aria-label={`Vídeo de ${source.provider}`} />;
}

function EmbedSource({ source, attempt, onState }: { source: Source; attempt: number; onState: (s: PlaybackState) => void }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const cb = useRef(onState);
  cb.current = onState;
  const yt = isYouTubeEmbed(source.url);

  useEffect(() => {
    cb.current({ kind: 'loading' });
    if (!yt) return;
    // YouTube publica el estado del reproductor por postMessage: así se puede confirmar la reproducción.
    const onMsg = (e: MessageEvent) => {
      if (!/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin) || e.source !== ref.current?.contentWindow) return;
      let data: { event?: string; info?: { playerState?: number } | number } | null = null;
      try {
        data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      const st = typeof data?.info === 'object' ? data.info?.playerState : data?.event === 'onStateChange' ? (data.info as number) : undefined;
      if (st === 1) cb.current({ kind: 'playing' });
    };
    addEventListener('message', onMsg);
    return () => removeEventListener('message', onMsg);
  }, [source.url, yt, attempt]);

  return (
    <iframe
      ref={ref}
      key={attempt}
      src={source.url}
      title={`Reproductor de ${source.provider}`}
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
      sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
      loading="lazy"
      onLoad={() => {
        cb.current({ kind: 'unverified' });
        if (yt) ref.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
      }}
    />
  );
}

const ERROR_TITLE = {
  compat: 'Formato no compatible',
  access: 'Acceso restringido',
  network: 'No llega la señal',
  unknown: 'No se pudo reproducir',
} as const;

export function Player({ source, state, online, attempt, hasAlternative, onState, onTryNext, onRetry, labels, autoPlay, nativeControls }: Props) {
  let body;
  if (!source) {
    body = (
      <div className="player-overlay">
        <div className="inner">
          <h3>{labels?.empty ? 'Sin canal' : 'Sin fuentes todavía'}</h3>
          <p>{labels?.empty ?? 'Añade una fuente a este partido para verlo desde aquí.'}</p>
        </div>
      </div>
    );
  } else if (source.kind === 'external') {
    const domain = domainOf(source.url);
    body = (
      <div className="player-overlay" data-testid="external-panel">
        <div className="inner">
          <IconExternal className="icon" />
          <p>Esta fuente se ve en la web del proveedor. Vas a salir de Tele90 hacia:</p>
          <span className="domain">{domain}</span>
          <a className="cta" href={source.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
            <IconExternal />
            Abrir proveedor
          </a>
          <p className="note">Lo que ocurra allí (anuncios, registro, región) depende de {source.provider}.</p>
        </div>
      </div>
    );
  } else if (!online) {
    body = (
      <div className="player-overlay">
        <div className="inner">
          <IconOffline className="icon" />
          <h3>Sin conexión</h3>
          <p>La agenda funciona sin conexión, pero para reproducir hace falta internet.</p>
        </div>
      </div>
    );
  } else {
    body = (
      <>
        {source.kind === 'video' ? <VideoSource key={source.id} source={source} attempt={attempt} onState={onState} autoPlay={autoPlay} nativeControls={nativeControls} /> : <EmbedSource key={source.id} source={source} attempt={attempt} onState={onState} />}
        {state?.kind === 'error' && (
          <div className="player-overlay" role="alert" data-testid="player-error">
            <div className="inner">
              <IconAlert className="icon" />
              <h3>{ERROR_TITLE[state.cause]}</h3>
              <p>{state.cause === 'unknown' ? 'No se pudo reproducir esta fuente.' : state.detail}</p>
              <div className="actions">
                <button type="button" className="cta" onClick={onTryNext} disabled={!hasAlternative}>
                  <IconRight />
                  {labels?.next ?? 'Probar otra fuente'}
                </button>
                <button type="button" className="ghost" onClick={onRetry}>
                  <IconRetry />
                  Reintentar
                </button>
              </div>
              {!hasAlternative && <p className="note">{labels?.noAlternative ?? 'No quedan fuentes sin fallos en esta ficha.'}</p>}
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="player-shell">
      <div className="player-frame" data-testid="player-frame">
        <div className="crt" key={`${source?.id ?? 'none'}-${attempt}`}>
          {body}
        </div>
      </div>
      <div className="player-chin">
        <span className="provider">{source ? source.provider : 'Sin fuente'}</span>
        {source && <StateLine state={source.kind === 'external' ? { kind: 'external' } : !online ? { kind: 'offline' } : state} kind={source.kind} />}
      </div>
    </div>
  );
}
