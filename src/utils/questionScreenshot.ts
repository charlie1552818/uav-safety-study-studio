/**
 * Capture a question's stem, options, and the user's own attempt
 * (strictly excluding answers, grading verdicts, explanations, and provenance)
 * as a crisp 2x PNG and write it directly to the system clipboard for instant Ctrl+V pasting.
 *
 * Uses dynamic import('modern-screenshot') so initial page load incurs 0 extra bytes,
 * caches a lean WOFF2-only KaTeX + JetBrains Mono Latin font sheet in memory so captures stay fast,
 * and preserves synchronous user-gesture tokens via Promise-backed ClipboardItem.
 */

export interface CaptureQuestionOptions {
  /** Fallback download filename (without .png) when clipboard image write is unavailable */
  fileName?: string;
  /** Padding in CSS px around the captured card so frame shadows never clip */
  paddingPx?: number;
  /** Render pixel ratio (default 2 for crisp HiDPI text & KaTeX math) */
  scale?: number;
}

export interface CaptureQuestionResult {
  method: 'clipboard' | 'download';
  width: number;
  height: number;
  byteSize: number;
}

let cachedLeanFontCssPromise: Promise<string> | null = null;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('font read failed'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Builds and caches a compact @font-face stylesheet containing only KaTeX WOFF2 math fonts
 * and JetBrains Mono Latin WOFF2 weights (~300 KB total vs ~6 MB raw fonts).
 * CJK body text renders directly with native OS sans-serif fonts inside SVG foreignObject.
 */
async function buildLeanEmbeddedFontCss(): Promise<string> {
  const rules: Array<{ family: string; weight: string; style: string; url: string }> = [];
  const seen = new Set<string>();

  for (const sheet of Array.from(document.styleSheets)) {
    let cssRules: CSSRuleList;
    try {
      cssRules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of Array.from(cssRules)) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const familyRaw = rule.style.getPropertyValue('font-family').trim();
      const familyClean = familyRaw.replace(/^['"]|['"]$/g, '');
      const isKatex = familyClean.startsWith('KaTeX_');
      const isMono = familyClean === 'JetBrains Mono';
      if (!isKatex && !isMono) continue;

      const src = rule.style.getPropertyValue('src');
      const woff2Matches = Array.from(src.matchAll(/url\(["']?([^"')]+?\.woff2(?:\?[^"')]+)?)["']?\)/gi));
      const pickedMatch = woff2Matches.find((m) => {
        const u = m[1];
        if (isMono && !/latin-\d+-normal/i.test(u)) return false;
        return true;
      });
      if (!pickedMatch) continue;

      const absUrl = new URL(pickedMatch[1], sheet.href || document.baseURI).href;
      const weight = rule.style.getPropertyValue('font-weight').trim() || '400';
      const style = rule.style.getPropertyValue('font-style').trim() || 'normal';
      const key = `${familyClean}|${weight}|${style}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rules.push({ family: familyClean, weight, style, url: absUrl });
    }
  }

  const embedded = await Promise.all(
    rules.map(async (r) => {
      try {
        const res = await fetch(r.url, { cache: 'force-cache' });
        if (!res.ok) return '';
        const dataUrl = await blobToDataUrl(await res.blob());
        return `@font-face{font-family:"${r.family}";font-weight:${r.weight};font-style:${r.style};src:url("${dataUrl}") format("woff2");}`;
      } catch {
        return '';
      }
    }),
  );

  return embedded.filter(Boolean).join('\n');
}

function getLeanEmbeddedFontCss(): Promise<string> {
  if (!cachedLeanFontCssPromise) {
    cachedLeanFontCssPromise = buildLeanEmbeddedFontCss().catch(() => {
      cachedLeanFontCssPromise = null;
      return '';
    });
  }
  return cachedLeanFontCssPromise;
}

function resolveCanvasBackground(): string {
  const rootStyle = window.getComputedStyle(document.documentElement);
  const tokenBg = rootStyle.getPropertyValue('--color-canvas').trim();
  if (tokenBg) return tokenBg;
  const bodyBg = window.getComputedStyle(document.body).backgroundColor;
  if (bodyBg && bodyBg !== 'rgba(0, 0, 0, 0)' && bodyBg !== 'transparent') {
    return bodyBg;
  }
  return '#ECE4D2';
}

function syncTextareaToStaticDiv(orig: HTMLTextAreaElement, cloned: HTMLTextAreaElement): void {
  const cs = window.getComputedStyle(orig);
  const mirror = document.createElement('div');
  mirror.className = 'capture-textarea-mirror';
  mirror.style.boxSizing = 'border-box';
  mirror.style.width = '100%';
  mirror.style.fontFamily = '"PingFang SC", "Microsoft YaHei", "Hiragino Sans GB", "Noto Sans SC", system-ui, sans-serif';
  mirror.style.fontSize = cs.fontSize;
  mirror.style.fontWeight = cs.fontWeight;
  mirror.style.lineHeight = cs.lineHeight;
  mirror.style.letterSpacing = cs.letterSpacing;
  mirror.style.padding = cs.padding;
  mirror.style.border = cs.border;
  mirror.style.borderRadius = cs.borderRadius;
  mirror.style.backgroundColor = cs.backgroundColor;
  mirror.style.boxShadow = cs.boxShadow;
  mirror.style.whiteSpace = 'pre-wrap';
  mirror.style.wordBreak = 'break-word';
  mirror.style.overflowWrap = 'anywhere';

  const trimmed = orig.value.trim();
  if (trimmed.length > 0) {
    mirror.style.color = cs.color;
    mirror.style.minHeight = `${Math.max(48, Math.round(orig.getBoundingClientRect().height))}px`;
    mirror.textContent = orig.value;
  } else {
    mirror.style.color =
      window.getComputedStyle(document.documentElement).getPropertyValue('--color-text-3').trim() ||
      '#5D574C';
    mirror.style.minHeight = '44px';
    mirror.textContent = '尚未填写主观题作答';
  }

  cloned.replaceWith(mirror);
}

async function waitForImagesDecoded(container: HTMLElement): Promise<void> {
  const imgs = Array.from(container.querySelectorAll('img'));
  if (imgs.length === 0) return;
  await Promise.all(
    imgs.map(async (img) => {
      try {
        if (!img.complete) {
          await new Promise<void>((resolve) => {
            const done = () => resolve();
            img.addEventListener('load', done, { once: true });
            img.addEventListener('error', done, { once: true });
            window.setTimeout(done, 4000);
          });
        }
        if (typeof img.decode === 'function') {
          await img.decode().catch(() => undefined);
        }
      } catch {
        // Ignore broken image decode errors so capture still proceeds
      }
    }),
  );
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const safeName = fileName.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 64) || 'question-capture';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function sanitizeCloneForAttemptCapture(sourceEl: HTMLElement, clone: HTMLElement): void {
  // 1. Strip explicitly ignored controls (buttons, grading badges/bars, kbd tips, answer links)
  clone.querySelectorAll('[data-capture-ignore="true"]').forEach((node) => node.remove());

  // 2. Reveal capture-only elements (e.g. neutral "我的作答" footer strip)
  clone.querySelectorAll<HTMLElement>('[data-capture-only="true"]').forEach((node) => {
    node.classList.remove('capture-only-hidden');
    node.style.display = 'flex';
  });

  // 3. Neutralize right/wrong grading styles on option cards so only the user's pick is shown
  clone.querySelectorAll<HTMLElement>('.option-card').forEach((card) => {
    card.classList.remove('option-card--correct', 'option-card--wrong', 'option-card--locked');
    card.removeAttribute('disabled');
    if (card.getAttribute('aria-pressed') === 'true') {
      card.classList.add('option-card--selected');
    } else {
      card.classList.remove('option-card--selected');
    }
  });

  // 4. Replace live textareas with auto-expanded static divs showing the complete draft text
  const origTextareas = Array.from(sourceEl.querySelectorAll('textarea')).filter(
    (ta) => !ta.closest('[data-capture-ignore="true"]'),
  );
  const clonedTextareas = Array.from(clone.querySelectorAll('textarea'));
  clonedTextareas.forEach((clonedTa, idx) => {
    const origTa = origTextareas[idx];
    if (origTa) {
      syncTextareaToStaticDiv(origTa, clonedTa);
    }
  });

  // 5. Sync live input values if any
  const origInputs = Array.from(sourceEl.querySelectorAll('input')).filter(
    (inp) => !inp.closest('[data-capture-ignore="true"]'),
  );
  const clonedInputs = Array.from(clone.querySelectorAll('input'));
  clonedInputs.forEach((ci, idx) => {
    const oi = origInputs[idx];
    if (!oi) return;
    ci.setAttribute('value', oi.value);
    if (oi.type === 'checkbox' || oi.type === 'radio') {
      if (oi.checked) ci.setAttribute('checked', 'checked');
      else ci.removeAttribute('checked');
    }
  });
}

/**
 * Renders the target DOM subtree (excluding `[data-capture-ignore="true"]` nodes and
 * neutralizing any right/wrong grading states) into a padded 2x PNG Blob with zero UI flicker.
 */
export async function captureElementToPngBlob(
  sourceEl: HTMLElement,
  options: CaptureQuestionOptions = {},
): Promise<{ blob: Blob; width: number; height: number }> {
  const [{ domToBlob }, leanFontCss] = await Promise.all([
    import('modern-screenshot'),
    getLeanEmbeddedFontCss(),
  ]);
  if (document.fonts?.ready) {
    await document.fonts.ready.catch(() => undefined);
  }

  const paddingPx = options.paddingPx ?? 20;
  const scale = options.scale ?? Math.min(2, Math.max(window.devicePixelRatio || 2, 2));
  const bgColor = resolveCanvasBackground();
  const rootStyle = window.getComputedStyle(document.documentElement);
  const surfaceBg = rootStyle.getPropertyValue('--color-surface').trim() || '#FAF6EC';
  const borderStrong = rootStyle.getPropertyValue('--color-border-strong').trim() || '#9B8E78';
  const frameShadow = rootStyle.getPropertyValue('--frame-shadow-sm').trim();
  const rect = sourceEl.getBoundingClientRect();
  const contentWidth = Math.max(360, Math.min(920, Math.round(rect.width) || 760));

  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.position = 'fixed';
  host.style.left = '-100000px';
  host.style.top = '0';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '-1';
  host.style.opacity = '1';

  const stage = document.createElement('div');
  stage.className = 'capture-offscreen-stage';
  stage.style.position = 'static';
  stage.style.width = `${contentWidth}px`;
  stage.style.padding = `${paddingPx}px`;
  stage.style.boxSizing = 'content-box';
  stage.style.backgroundColor = bgColor;
  stage.style.color = window.getComputedStyle(document.body).color;
  stage.style.fontFamily =
    '"PingFang SC", "Microsoft YaHei", "Hiragino Sans GB", "Noto Sans SC", system-ui, sans-serif';

  const frame = document.createElement('div');
  frame.style.backgroundColor = surfaceBg;
  frame.style.border = `1px solid ${borderStrong}`;
  if (frameShadow) frame.style.boxShadow = frameShadow;
  frame.style.padding = '20px';
  frame.style.boxSizing = 'border-box';
  frame.style.width = `${contentWidth}px`;

  const clone = sourceEl.cloneNode(true) as HTMLElement;
  clone.style.width = '100%';
  clone.style.maxWidth = '100%';
  clone.style.margin = '0';

  sanitizeCloneForAttemptCapture(sourceEl, clone);

  frame.appendChild(clone);
  stage.appendChild(frame);
  host.appendChild(stage);
  document.body.appendChild(host);

  try {
    await waitForImagesDecoded(stage);
    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));

    const stageRect = stage.getBoundingClientRect();
    const outWidth = Math.max(1, Math.ceil(stageRect.width));
    const outHeight = Math.max(1, Math.ceil(stageRect.height));

    const blob = await domToBlob(stage, {
      width: outWidth,
      height: outHeight,
      scale,
      type: 'image/png',
      backgroundColor: bgColor,
      font: leanFontCss ? { cssText: leanFontCss } : false,
      features: {
        copyScrollbar: false,
      },
    });

    if (!blob || blob.size === 0) {
      throw new Error('截图生成为空');
    }
    return {
      blob,
      width: Math.round(outWidth * scale),
      height: Math.round(outHeight * scale),
    };
  } finally {
    if (host.parentNode) {
      host.parentNode.removeChild(host);
    }
  }
}

async function writeBlobPromiseToClipboardOrDownload(
  capturePromise: Promise<{ blob: Blob; width: number; height: number }>,
  fileName: string,
): Promise<CaptureQuestionResult> {
  const blobPromise = capturePromise.then((res) => res.blob);

  const canClipboardWrite =
    typeof window !== 'undefined' &&
    typeof ClipboardItem !== 'undefined' &&
    Boolean(navigator.clipboard) &&
    typeof navigator.clipboard.write === 'function';

  if (canClipboardWrite) {
    try {
      // Pass Promise<Blob> synchronously inside the click gesture so Chrome / Edge / Safari / Firefox accept it
      const item = new ClipboardItem({ 'image/png': blobPromise });
      await navigator.clipboard.write([item]);
      const resolved = await capturePromise;
      return {
        method: 'clipboard',
        width: resolved.width,
        height: resolved.height,
        byteSize: resolved.blob.size,
      };
    } catch {
      // Fallback for browsers that require a resolved Blob inside ClipboardItem
      try {
        const resolved = await capturePromise;
        const item = new ClipboardItem({ 'image/png': resolved.blob });
        await navigator.clipboard.write([item]);
        return {
          method: 'clipboard',
          width: resolved.width,
          height: resolved.height,
          byteSize: resolved.blob.size,
        };
      } catch {
        const resolved = await capturePromise;
        triggerBlobDownload(resolved.blob, fileName);
        return {
          method: 'download',
          width: resolved.width,
          height: resolved.height,
          byteSize: resolved.blob.size,
        };
      }
    }
  }

  const resolved = await capturePromise;
  triggerBlobDownload(resolved.blob, fileName);
  return {
    method: 'download',
    width: resolved.width,
    height: resolved.height,
    byteSize: resolved.blob.size,
  };
}

/**
 * Captures a live question element and writes the crisp 2x PNG straight to the clipboard.
 */
export function captureAndCopyQuestionImage(
  sourceEl: HTMLElement,
  options: CaptureQuestionOptions = {},
): Promise<CaptureQuestionResult> {
  const capturePromise = captureElementToPngBlob(sourceEl, options);
  return writeBlobPromiseToClipboardOrDownload(capturePromise, options.fileName ?? 'question-capture');
}

/**
 * Captures an element resolved asynchronously (for example, an off-screen render of a full
 * question from search results) while still invoking ClipboardItem synchronously on click.
 */
export function captureAndCopyAsyncQuestionImage(
  resolveSourceEl: () => Promise<HTMLElement>,
  options: CaptureQuestionOptions = {},
): Promise<CaptureQuestionResult> {
  const capturePromise = resolveSourceEl().then((el) => captureElementToPngBlob(el, options));
  return writeBlobPromiseToClipboardOrDownload(capturePromise, options.fileName ?? 'question-capture');
}
