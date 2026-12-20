import { useEffect, useRef, useState } from 'react';
import type { NormRect } from '../types/study';
import { acquirePdfDocEntry, evictPdfDoc, withRenderSlot } from '../utils/pdfEngine';
import type { VaultLoadProgress } from '../utils/cryptoVault';

interface EncryptedPdfRegionClipProps {
  pdfUrl: string;
  pageNum: number;
  x0?: number;
  y0: number;
  x1?: number;
  y1: number;
  highlights?: NormRect[];
  zoom?: number;
  maxCssWidth?: number;
  lazy?: boolean;
  compact?: boolean;
  docTitle: string;
  onClickCanvas?: () => void;
}

function formatMb(bytes: number): string {
  if (bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  return mb >= 10 ? `${mb.toFixed(1)} MB` : `${mb.toFixed(2)} MB`;
}

export function EncryptedPdfRegionClip({
  pdfUrl,
  pageNum,
  x0 = 0.02,
  y0,
  x1 = 0.98,
  y1,
  highlights,
  zoom = 1,
  maxCssWidth,
  lazy = false,
  compact = false,
  docTitle,
  onClickCanvas,
}: EncryptedPdfRegionClipProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [inView, setInView] = useState(!lazy);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>(lazy ? 'idle' : 'loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [retryNonce, setRetryNonce] = useState(0);
  const [progress, setProgress] = useState<VaultLoadProgress>({
    phase: 'engine',
    loaded: 0,
    total: 0,
  });

  useEffect(() => {
    if (!lazy || inView) return;
    const node = hostRef.current;
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          obs.disconnect();
        }
      },
      { rootMargin: '480px 0px' },
    );
    obs.observe(node);
    return () => obs.disconnect();
  }, [lazy, inView]);

  const highlightKey = highlights ? JSON.stringify(highlights) : '';

  useEffect(() => {
    if (!inView) return;
    let cancelled = false;
    let activeTask: { cancel: () => void; promise: Promise<void> } | null = null;
    let unsub: (() => void) | null = null;

    setStatus('loading');
    setErrorMsg('');

    (async () => {
      try {
        const entry = acquirePdfDocEntry(pdfUrl);
        setProgress(entry.progress);
        const onProg = (p: VaultLoadProgress) => {
          if (!cancelled) setProgress(p);
        };
        entry.listeners.add(onProg);
        unsub = () => entry.listeners.delete(onProg);

        const doc = await entry.promise;
        if (cancelled) return;

        const safePage = Math.max(1, Math.min(doc.numPages, pageNum));

        await withRenderSlot(async () => {
          if (cancelled) return;
          const page = await doc.getPage(safePage);
          if (cancelled) return;

          const canvas = canvasRef.current;
          const host = hostRef.current;
          if (!canvas || !host) return;

          const baseVp = page.getViewport({ scale: 1 });
          const safeX0 = Math.max(0, Math.min(0.9, x0));
          const safeX1 = Math.max(safeX0 + 0.12, Math.min(1, x1));
          const safeY0 = Math.max(0, Math.min(0.95, y0));
          const safeY1 = Math.max(safeY0 + 0.06, Math.min(1, y1));

          const cropX = safeX0 * baseVp.width;
          const cropY = safeY0 * baseVp.height;
          const cropW = (safeX1 - safeX0) * baseVp.width;
          const cropH = (safeY1 - safeY0) * baseVp.height;

          const hostAvail = Math.max(260, host.clientWidth - (compact ? 12 : 24));
          const targetW = maxCssWidth ? Math.min(hostAvail, maxCssWidth) : hostAvail;
          const cssScale = Math.max(0.65, Math.min(2.6, (targetW / cropW) * zoom));
          const rawDpr = Math.min(Math.max(window.devicePixelRatio || 1, 1.8), 2.5);
          const maxSide = 3800;
          const capFactor = Math.min(
            1,
            maxSide / Math.max(cropW * cssScale * rawDpr, cropH * cssScale * rawDpr, 1),
          );
          const renderScale = cssScale * rawDpr * capFactor;

          const pxW = Math.max(1, Math.ceil(cropW * renderScale));
          const pxH = Math.max(1, Math.ceil(cropH * renderScale));
          canvas.width = pxW;
          canvas.height = pxH;
          canvas.style.width = `${Math.max(1, Math.floor(cropW * cssScale))}px`;
          canvas.style.height = `${Math.max(1, Math.floor(cropH * cssScale))}px`;

          const ctx = canvas.getContext('2d', { alpha: false });
          if (!ctx) return;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, pxW, pxH);

          const viewport = page.getViewport({ scale: renderScale });
          const task = page.render({
            canvas,
            canvasContext: ctx,
            viewport,
            transform: [1, 0, 0, 1, -cropX * renderScale, -cropY * renderScale],
            background: 'rgb(255, 255, 255)',
          });
          activeTask = task;
          await task.promise;
          if (cancelled) return;

          // Paint translucent golden-yellow highlighter strokes over matched text rectangles
          if (highlights && highlights.length > 0) {
            ctx.save();
            ctx.globalCompositeOperation = 'multiply';
            ctx.fillStyle = 'rgba(254, 215, 76, 0.78)';
            const padX = Math.max(2, renderScale * 1.4);
            const padY = Math.max(1, renderScale * 0.9);
            let minPx = pxW;
            let minPy = pxH;
            let maxPx = 0;
            let maxPy = 0;

            for (const [rx0, ry0, rx1, ry1] of highlights) {
              const bx0 = (rx0 * baseVp.width - cropX) * renderScale - padX;
              const by0 = (ry0 * baseVp.height - cropY) * renderScale - padY;
              const bx1 = (rx1 * baseVp.width - cropX) * renderScale + padX;
              const by1 = (ry1 * baseVp.height - cropY) * renderScale + padY;
              const cx0 = Math.max(0, bx0);
              const cy0 = Math.max(0, by0);
              const cw = Math.max(4, Math.min(pxW, bx1) - cx0);
              const ch = Math.max(4, Math.min(pxH, by1) - cy0);
              ctx.fillRect(cx0, cy0, cw, ch);
              if (cx0 < minPx) minPx = cx0;
              if (cy0 < minPy) minPy = cy0;
              if (cx0 + cw > maxPx) maxPx = cx0 + cw;
              if (cy0 + ch > maxPy) maxPy = cy0 + ch;
            }

            // Crisp amber left vertical callout bar beside highlighted block
            if (maxPy > minPy) {
              ctx.globalCompositeOperation = 'source-over';
              ctx.fillStyle = '#C96A08';
              const barW = Math.max(3, Math.round(renderScale * 2.1));
              const barX = Math.max(0, minPx - barW - Math.round(renderScale * 2.5));
              ctx.fillRect(barX, minPy, barW, maxPy - minPy);
            }
            ctx.restore();
          }
        });

        if (!cancelled) {
          setStatus('ready');
        }
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : '原文截图渲染失败';
        if (msg.toLowerCase().includes('cancel')) return;
        setErrorMsg(msg);
        setStatus('error');
      } finally {
        if (unsub) unsub();
      }
    })();

    return () => {
      cancelled = true;
      if (unsub) unsub();
      if (activeTask) {
        try {
          activeTask.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [inView, pdfUrl, pageNum, x0, y0, x1, y1, highlightKey, zoom, maxCssWidth, compact, retryNonce]);

  const progressText =
    progress.phase === 'downloading' && progress.total > 0
      ? `正在加载加密原文 ${formatMb(progress.loaded)} / ${formatMb(progress.total)}`
      : progress.phase === 'decrypting'
        ? '正在本地内存解密论文…'
        : `正在截取第 ${pageNum} 页原文高亮区域…`;

  return (
    <div ref={hostRef} className={compact ? 'clip-stage clip-stage--compact' : 'clip-stage'}>
      {(status === 'idle' || status === 'loading') && (
        <div className="clip-loading" role="status" aria-live="polite">
          <div className="skeleton-line" style={{ width: '62%' }} />
          <div className="skeleton-line" style={{ width: '90%' }} />
          <div className="skeleton-line" style={{ width: '74%' }} />
          <span className="clip-loading__label mono">
            {status === 'idle' ? `滚动至此处后自动渲染第 ${pageNum} 页原文高亮截图` : progressText}
          </span>
        </div>
      )}

      {status === 'error' && (
        <div className="pdf-error-box" role="alert">
          <p className="pdf-error-title">原文截图加载失败：{errorMsg}</p>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={() => {
              evictPdfDoc(pdfUrl);
              setRetryNonce((n) => n + 1);
            }}
          >
            重试加载
          </button>
        </div>
      )}

      <canvas
        ref={canvasRef}
        onClick={onClickCanvas}
        aria-label={`${docTitle} 第 ${pageNum} 页原文高亮截图`}
        className={[
          'clip-canvas',
          status === 'ready' ? '' : 'clip-canvas--loading',
          onClickCanvas ? 'clip-canvas--clickable' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      />
    </div>
  );
}
