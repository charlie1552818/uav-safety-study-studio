import { useMemo, useState } from 'react';
import { ArrowUpRight, BookOpen, CheckCircle2, GitBranch } from 'lucide-react';
import type { DrawerTarget, PracticeState, ProvenanceRole, StudyDataset } from '../types/study';
import { RichMathMarkdown } from './RichMathMarkdown';

function inferRole(docId: string): ProvenanceRole {
  if (docId === 'M01') return '初稿主论文';
  if (docId === 'M02' || docId === 'M03') return '中文完整报告';
  if (docId.startsWith('T')) return '经典教材讲义';
  if (docId.startsWith('H')) return '硬件预研文档';
  return '核心参考文献';
}

interface ProofMapViewProps {
  dataset: StudyDataset;
  practice: PracticeState;
  onJumpQuestion: (qid: string) => void;
  onOpenDrawer: (target: DrawerTarget) => void;
}

export function ProofMapView({
  dataset,
  practice,
  onJumpQuestion,
  onOpenDrawer,
}: ProofMapViewProps) {
  const [activeChainId, setActiveChainId] = useState<string>('ALL');
  const qById = useMemo(
    () => Object.fromEntries(dataset.questions.map((q) => [q.id, q])),
    [dataset.questions],
  );

  const visibleChains = useMemo(
    () =>
      activeChainId === 'ALL'
        ? dataset.proofChains
        : dataset.proofChains.filter((c) => c.id === activeChainId),
    [dataset.proofChains, activeChainId],
  );

  return (
    <div className="proofmap-layout">
      <section className="panel proofmap-hero">
        <div className="proofmap-hero__head">
          <GitBranch size={18} />
          <h1>主稿证明链、开放补测与 75 篇文献支撑脉络导览</h1>
        </div>
        <p className="proofmap-hero__desc">
          按核心理论证明链与文献技术路线串联主稿与中文报告中的全部假设、引理、定理、证明子步骤、开放局限与待测实验，以及 75 篇本地核验文献和经典开放教材讲义。点击题号直达刷题，点击页码即刻在侧边抽屉展开加密原件 PDF。
        </p>
        <div className="chip-row" style={{ marginTop: '12px' }}>
          <button
            type="button"
            className={activeChainId === 'ALL' ? 'filter-chip filter-chip--active' : 'filter-chip'}
            onClick={() => setActiveChainId('ALL')}
          >
            全部专题脉络
          </button>
          {dataset.proofChains.map((c) => (
            <button
              key={c.id}
              type="button"
              className={activeChainId === c.id ? 'filter-chip filter-chip--active' : 'filter-chip'}
              onClick={() => setActiveChainId(c.id)}
            >
              {c.code} {c.title}
            </button>
          ))}
        </div>
      </section>

      <div className="chain-list">
        {visibleChains.map((chain) => {
          const allIds = chain.nodes.flatMap((n) => n.questionIds);
          const done = allIds.filter((id) => practice.doneKeys[id]).length;
          const pct = Math.round((done / Math.max(1, allIds.length)) * 100);

          return (
            <section key={chain.id} className="panel panel--framed chain-card">
              <header className="chain-card__head">
                <div>
                  <div className="chain-card__badges">
                    <span className="chain-code mono">{chain.code}</span>
                    <span className="meta-chip mono">
                      已练 {done} / {allIds.length} 题 | {pct}%
                    </span>
                  </div>
                  <h2 className="chain-card__title">{chain.title}</h2>
                  <p className="chain-card__summary">{chain.summary}</p>
                </div>
              </header>

              <div className="chain-nodes">
                {chain.nodes.map((node, idx) => {
                  const nodeDone = node.questionIds.filter((id) => practice.doneKeys[id]).length;
                  return (
                    <div key={`${chain.id}-${idx}`} className="chain-node">
                      <div className="chain-node__top">
                        <span className="chain-node__step mono">{node.paperCode}</span>
                        <strong className="chain-node__label">{node.label}</strong>
                        <span className="chain-node__stat mono">
                          {nodeDone}/{node.questionIds.length}
                        </span>
                        <button
                          type="button"
                          className="btn btn--secondary btn--xs"
                          onClick={() =>
                            onOpenDrawer({
                              docId: node.docId,
                              page: node.page,
                              initialMode: 'full',
                              role: inferRole(node.docId),
                              whyRelevant: node.summary,
                            })
                          }
                        >
                          <BookOpen size={12} />
                          <span>打开原文 p.{node.page}</span>
                        </button>
                      </div>

                      {node.summary && <p className="chain-node__summary">{node.summary}</p>}

                      <div className="chain-node__pills">
                        {node.questionIds.map((qid) => {
                          const q = qById[qid];
                          if (!q) return null;
                          const isDone = Boolean(practice.doneKeys[qid]);
                          return (
                            <button
                              key={qid}
                              type="button"
                              className={isDone ? 'q-pill q-pill--done' : 'q-pill'}
                              onClick={() => onJumpQuestion(qid)}
                              title={q.title.replace(/\$/g, '')}
                            >
                              {isDone && <CheckCircle2 size={12} />}
                              <span className="mono">{qid}</span>
                              <span className="q-pill__type">{q.type}</span>
                              <span className="q-pill__title">
                                <RichMathMarkdown content={q.title} inline />
                              </span>
                              <ArrowUpRight size={12} />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
