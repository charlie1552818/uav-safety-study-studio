import { Fragment, useState } from 'react';
import { BookOpen, Check, Copy, Highlighter, Maximize2, Scissors } from 'lucide-react';
import { PDF_CATALOG_BY_ID } from '../data/pdfCatalog.generated';
import type { ProvenanceAnchor } from '../types/study';
import { EncryptedPdfRegionClip } from './EncryptedPdfRegionClip';
import { RichMathMarkdown } from './RichMathMarkdown';

interface QuestionEvidenceBlockProps {
  questionId: string;
  provenance: ProvenanceAnchor[];
  onOpenProvenance: (anchor: ProvenanceAnchor, initialMode: 'clip' | 'full') => void;
}

function renderHighlightedQuote(quote: string, phrase: string) {
  const cleanPhrase = phrase.trim();
  if (!cleanPhrase) return quote;
  const idx = quote.toLowerCase().indexOf(cleanPhrase.toLowerCase());
  if (idx < 0) return quote;
  const before = quote.slice(0, idx);
  const hit = quote.slice(idx, idx + cleanPhrase.length);
  const after = quote.slice(idx + cleanPhrase.length);
  return (
    <Fragment>
      {before}
      <mark className="quote-mark">{hit}</mark>
      {after}
    </Fragment>
  );
}

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
}

export function QuestionEvidenceBlock({
  questionId,
  provenance,
  onOpenProvenance,
}: QuestionEvidenceBlockProps) {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const handleCopy = async (idx: number, anchor: ProvenanceAnchor) => {
    const payload = `[${anchor.docTitle}, ${anchor.section}, p.${anchor.page}] "${anchor.quote}"`;
    await copyText(payload);
    setCopiedIdx(idx);
    window.setTimeout(() => setCopiedIdx((cur) => (cur === idx ? null : cur)), 1600);
  };

  return (
    <section className="evidence-box" aria-label="原文高亮截图与逐字引文">
      <div className="evidence-box__head">
        <Highlighter size={14} aria-hidden="true" />
        <span>原文高亮截图与逐字引文</span>
        <span className="mono evidence-box__count">{provenance.length} 处原文实证</span>
      </div>

      <div className="evidence-list">
        {provenance.map((anchor, idx) => {
          const doc = PDF_CATALOG_BY_ID[anchor.docId];
          const isCopied = copiedIdx === idx;
          return (
            <div key={`${questionId}-ev-${idx}`} className="evidence-item">
              <div className="evidence-item__head">
                <div className="evidence-item__meta">
                  <span className={`role-chip role-chip--${anchor.role}`}>{anchor.role}</span>
                  <span className="evidence-item__doc">{anchor.docTitle}</span>
                  {anchor.section && <span className="meta-chip">{anchor.section}</span>}
                  <span className="meta-chip mono">
                    p.{anchor.page} / {anchor.totalPages}
                  </span>
                </div>

                <div className="evidence-item__actions">
                  <button
                    type="button"
                    className="btn btn--quiet btn--xs"
                    onClick={() => handleCopy(idx, anchor)}
                    title="复制带页码的英文原文引用"
                  >
                    {isCopied ? <Check size={12} /> : <Copy size={12} />}
                    <span>{isCopied ? '已复制引文' : '复制原文'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn--secondary btn--xs"
                    onClick={() => onOpenProvenance(anchor, 'clip')}
                  >
                    <Scissors size={12} />
                    <span>放大截图</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn--primary btn--xs"
                    onClick={() => onOpenProvenance(anchor, 'full')}
                  >
                    <BookOpen size={12} />
                    <span>整页精读</span>
                  </button>
                </div>
              </div>

              <div className="evidence-pair">
                <div className="evidence-shot-col">
                  <div className="evidence-shot-label">
                    <span className="mono">PDF 原页高亮实拍</span>
                    <button
                      type="button"
                      className="evidence-zoom-link"
                      onClick={() => onOpenProvenance(anchor, 'clip')}
                    >
                      <Maximize2 size={11} />
                      <span>点击放大</span>
                    </button>
                  </div>
                  {doc ? (
                    <EncryptedPdfRegionClip
                      pdfUrl={doc.pdfUrl}
                      pageNum={anchor.page}
                      x0={anchor.x0}
                      y0={anchor.y0}
                      x1={anchor.x1}
                      y1={anchor.y1}
                      highlights={anchor.highlights}
                      lazy
                      compact
                      maxCssWidth={560}
                      docTitle={anchor.docTitle}
                      onClickCanvas={() => onOpenProvenance(anchor, 'clip')}
                    />
                  ) : (
                    <div className="clip-loading">
                      <span className="clip-loading__label mono">未找到对应 PDF 索引</span>
                    </div>
                  )}
                </div>

                <div className="evidence-quote-col">
                  <div className="evidence-quote-kicker">
                    <span className="quote-badge-char" aria-hidden="true">
                      引
                    </span>
                    <span>原文逐字摘录</span>
                  </div>
                  <blockquote className="evidence-blockquote">
                    “{renderHighlightedQuote(anchor.quote, anchor.highlightPhrase)}”
                  </blockquote>
                  <div className="evidence-why">
                    <span className="evidence-why__lbl">对应解析依据：</span>
                    <RichMathMarkdown content={anchor.whyRelevant} inline />
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
