import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Bookmark,
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileSearch,
  FileText,
  Grid2x2,
  History,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Search,
  Send,
  Shuffle,
  Sparkles,
  Star,
  Timer,
  TrendingUp,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type {
  DrawerTarget,
  PaperSubmission,
  PracticeState,
  ProvenanceAnchor,
  ProvenanceRole,
  QuestionOption,
  QuestionType,
  SectionTag,
  SelfRating,
  StudyDataset,
  StudyPaper,
  StudyQuestion,
} from '../types/study';
import { computeNextSrsDue } from '../utils/storage';
import {
  captureAndCopyAsyncQuestionImage,
  captureAndCopyQuestionImage,
} from '../utils/questionScreenshot';
import { QuestionEvidenceBlock } from './QuestionEvidenceBlock';
import { RichMathMarkdown } from './RichMathMarkdown';

type BankTab = 'papers' | 'custom' | 'wrong' | 'bookmarks' | 'srs' | 'search';
type PracticeMode = 'instant' | 'exam';
type EvidenceVisibility = 'always' | 'after';

const SHUFFLE_STORAGE_KEY = 'uav-safety-shuffle-v1';

const ALL_SECTION_TAGS: SectionTag[] = [
  '动力学与滞后建模',
  '误差管与估计延迟',
  '制动几何与双峰阈值',
  '非凸投影与多机分隔',
  '仿真与六自由度鲁棒',
  '开放问题与补测实验',
  '经典文献精读',
];

const ALL_QUESTION_TYPES: QuestionType[] = ['单选题', '多选题', '推导证明题', '开放补测题'];

const RATING_LABELS: Record<SelfRating, string> = {
  mastered: '已掌握',
  fuzzy: '有点模糊',
  missed: '不会并入错题',
};

const DISPLAY_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

function inferDocRole(docId: string): ProvenanceRole {
  if (docId === 'M01') return '初稿主论文';
  if (docId === 'M02' || docId === 'M03') return '中文完整报告';
  if (docId.startsWith('T')) return '经典教材讲义';
  if (docId.startsWith('H')) return '硬件预研文档';
  return '核心参考文献';
}

function isMcq(q: StudyQuestion): boolean {
  return q.options.length > 0 && q.answerKeys.length > 0;
}

function arraysEqualAsSets(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const s = new Set(a);
  return b.every((x) => s.has(x));
}

function getGradeResult(q: StudyQuestion, practice: PracticeState): 'ungraded' | 'correct' | 'wrong' {
  if (!isMcq(q)) return 'ungraded';
  if (!practice.submittedKeys[q.id]) return 'ungraded';
  const picked = practice.selectedOptions[q.id] || [];
  if (picked.length === 0) return 'ungraded';
  return arraysEqualAsSets(picked, q.answerKeys) ? 'correct' : 'wrong';
}

function isQuestionWrong(q: StudyQuestion, practice: PracticeState): boolean {
  if (isMcq(q)) {
    return getGradeResult(q, practice) === 'wrong';
  }
  return practice.selfRatings[q.id] === 'missed' || practice.selfRatings[q.id] === 'fuzzy';
}

function deterministicShuffle<T>(arr: T[], seedStr: string): T[] {
  const copy = [...arr];
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  for (let i = copy.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function randomShuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${mi}`;
}

interface ShuffledOptionView {
  isShuffled: boolean;
  entries: Array<{ item: QuestionOption; originalKey: string; displayKey: string }>;
  origToDisplay: Record<string, string>;
  displayToOrig: Record<string, string>;
}

function buildOptionView(q: StudyQuestion, enabled: boolean, seedStr: string): ShuffledOptionView {
  const ordered = enabled ? deterministicShuffle(q.options, seedStr) : q.options;
  const origToDisplay: Record<string, string> = {};
  const displayToOrig: Record<string, string> = {};
  const entries = ordered.map((item, idx) => {
    const displayKey = enabled ? DISPLAY_LETTERS[idx] ?? item.key : item.key;
    origToDisplay[item.key] = displayKey;
    displayToOrig[displayKey] = item.key;
    return { item, originalKey: item.key, displayKey };
  });
  return { isShuffled: enabled, entries, origToDisplay, displayToOrig };
}

interface MockExamBankProps {
  dataset: StudyDataset;
  practice: PracticeState;
  onChangePractice: (updater: (prev: PracticeState) => PracticeState) => void;
  onOpenDrawer: (target: DrawerTarget) => void;
  jumpQuestionId: string | null;
  onClearJump: () => void;
}

export function MockExamBank({
  dataset,
  practice,
  onChangePractice,
  onOpenDrawer,
  jumpQuestionId,
  onClearJump,
}: MockExamBankProps) {
  const [tab, setTab] = useState<BankTab>('papers');
  const [activePaperId, setActivePaperId] = useState<number>(dataset.papers[0]?.id ?? 0);
  const [activeTrack, setActiveTrack] = useState<string>('ALL');
  const [paperFilterText, setPaperFilterText] = useState('');
  const [paperGridOpen, setPaperGridOpen] = useState<boolean>(false);

  const [mode, setMode] = useState<PracticeMode>('instant');
  const [evidenceMode, setEvidenceMode] = useState<EvidenceVisibility>('always');
  const [shuffleOpts, setShuffleOpts] = useState<boolean>(() => {
    try {
      const raw = window.localStorage.getItem(SHUFFLE_STORAGE_KEY);
      return raw === null ? false : raw === '1';
    } catch {
      return false;
    }
  });
  const [sessionSalt] = useState<number>(() => Math.floor(Math.random() * 100000));
  const [retryNonceMap, setRetryNonceMap] = useState<Record<string, number>>({});

  const [curIndex, setCurIndex] = useState<number>(0);
  const [typeFilter, setTypeFilter] = useState<'ALL' | QuestionType>('ALL');
  const [diffFilter, setDiffFilter] = useState<'ALL' | '基础' | '进阶' | '困难'>('ALL');
  const [sectionFilter, setSectionFilter] = useState<'ALL' | SectionTag>('ALL');
  const [searchText, setSearchText] = useState('');

  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [openNotes, setOpenNotes] = useState<Record<string, boolean>>({});
  const [historyExpandedId, setHistoryExpandedId] = useState<string | null>(null);
  const [showDashboard, setShowDashboard] = useState<boolean>(false);
  const [lastSubmission, setLastSubmission] = useState<PaperSubmission | null>(null);
  const [lastElapsedSec, setLastElapsedSec] = useState<number | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState<boolean>(false);
  const [returnToSearchActive, setReturnToSearchActive] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [capturingId, setCapturingId] = useState<string | null>(null);
  const [copiedShotId, setCopiedShotId] = useState<string | null>(null);
  const [searchCaptureQ, setSearchCaptureQ] = useState<StudyQuestion | null>(null);

  // Custom quiz generator state
  const allTrackNames = useMemo(() => dataset.summary.tracks.map((t) => t.name), [dataset.summary.tracks]);
  const [customTracks, setCustomTracks] = useState<string[]>(() =>
    dataset.summary.tracks.map((t) => t.name),
  );
  const [customOnlyMcq, setCustomOnlyMcq] = useState<boolean>(false);
  const [customShuffle, setCustomShuffle] = useState<boolean>(true);
  const [customCount, setCustomCount] = useState<number>(20);
  const [customSessionIds, setCustomSessionIds] = useState<string[]>([]);
  const [customSessionTitle, setCustomSessionTitle] = useState<string>('自由组卷冲刺');

  // Exam countdown timer
  const [timerDurationMin, setTimerDurationMin] = useState<number>(60);
  const [timerRemainingSec, setTimerRemainingSec] = useState<number>(60 * 60);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);

  const importInputRef = useRef<HTMLInputElement | null>(null);
  const quizTopRef = useRef<HTMLDivElement | null>(null);
  const questionCaptureRef = useRef<HTMLDivElement | null>(null);
  const searchCaptureRef = useRef<HTMLDivElement | null>(null);
  const searchCaptureResolverRef = useRef<((el: HTMLElement) => void) | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  const autoSubmitRef = useRef<() => void>(() => undefined);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2600);
  };

  useEffect(() => {
    if (!searchCaptureQ) return;
    let cancelled = false;
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (cancelled) return;
        const el = searchCaptureRef.current;
        const resolver = searchCaptureResolverRef.current;
        if (el && resolver) {
          searchCaptureResolverRef.current = null;
          resolver(el);
        }
      });
    });
    return () => {
      cancelled = true;
    };
  }, [searchCaptureQ]);

  const markCopiedFeedback = (qid: string, method: 'clipboard' | 'download') => {
    setCopiedShotId(qid);
    if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = window.setTimeout(() => {
      setCopiedShotId((cur) => (cur === qid ? null : cur));
    }, 2000);
    if (method === 'clipboard') {
      showToast(`已复制 ${qid} 题目与作答截图到剪贴板，可直接 Ctrl+V 粘贴`);
    } else {
      showToast(`当前环境限制直接写入剪贴板图片，已自动下载 ${qid} 截图 PNG`);
    }
  };

  const handleCaptureCurrentQuestion = (q: StudyQuestion) => {
    const target = questionCaptureRef.current;
    if (!target || capturingId) return;
    setCapturingId(q.id);
    // Invoke synchronously inside click handler to preserve ClipboardItem user-gesture token
    void captureAndCopyQuestionImage(target, { fileName: `非光滑无人机-${q.id}` })
      .then((res) => {
        markCopiedFeedback(q.id, res.method);
      })
      .catch(() => {
        showToast('生成截图失败，请重试');
      })
      .finally(() => {
        setCapturingId((cur) => (cur === q.id ? null : cur));
      });
  };

  const handleCaptureSearchQuestion = (q: StudyQuestion) => {
    if (capturingId) return;
    setCapturingId(q.id);
    setSearchCaptureQ(q);
    void captureAndCopyAsyncQuestionImage(
      () =>
        new Promise<HTMLElement>((resolve, reject) => {
          searchCaptureResolverRef.current = resolve;
          window.setTimeout(() => {
            if (searchCaptureResolverRef.current === resolve) {
              searchCaptureResolverRef.current = null;
              reject(new Error('capture staging timeout'));
            }
          }, 3000);
        }),
      { fileName: `非光滑无人机-${q.id}` },
    )
      .then((res) => {
        markCopiedFeedback(q.id, res.method);
      })
      .catch(() => {
        showToast('生成截图失败，请重试');
      })
      .finally(() => {
        searchCaptureResolverRef.current = null;
        setSearchCaptureQ(null);
        setCapturingId((cur) => (cur === q.id ? null : cur));
      });
  };

  const qById = useMemo(() => {
    const map = new Map<string, StudyQuestion>();
    for (const q of dataset.questions) map.set(q.id, q);
    return map;
  }, [dataset.questions]);

  const paperById = useMemo(() => {
    const map = new Map<number, StudyPaper>();
    for (const p of dataset.papers) map.set(p.id, p);
    return map;
  }, [dataset.papers]);

  const activePaper = useMemo(
    () => paperById.get(activePaperId) ?? dataset.papers[0],
    [paperById, activePaperId, dataset.papers],
  );

  const activePaperIndex = useMemo(
    () => dataset.papers.findIndex((p) => p.id === activePaper?.id),
    [dataset.papers, activePaper],
  );

  const filteredPapers = useMemo(() => {
    const kw = paperFilterText.trim().toLowerCase();
    return dataset.papers.filter((p) => {
      if (activeTrack !== 'ALL' && p.track !== activeTrack) return false;
      if (!kw) return true;
      return (
        p.code.toLowerCase().includes(kw) ||
        p.titleZh.toLowerCase().includes(kw) ||
        p.titleEn.toLowerCase().includes(kw) ||
        p.authors.toLowerCase().includes(kw) ||
        p.venue.toLowerCase().includes(kw) ||
        String(p.year).includes(kw)
      );
    });
  }, [dataset.papers, activeTrack, paperFilterText]);

  const nowTs = Date.now();

  const stats = useMemo(() => {
    let doneCount = 0;
    let objSubmitted = 0;
    let objCorrect = 0;
    let wrongCount = 0;
    let bookmarkCount = 0;
    let srsDueCount = 0;

    for (const q of dataset.questions) {
      if (practice.doneKeys[q.id]) doneCount++;
      if (practice.bookmarkedKeys[q.id]) bookmarkCount++;
      if (isQuestionWrong(q, practice)) wrongCount++;
      if (isMcq(q) && practice.submittedKeys[q.id]) {
        objSubmitted++;
        const picked = practice.selectedOptions[q.id] || [];
        if (arraysEqualAsSets(picked, q.answerKeys)) objCorrect++;
      }
      const due = practice.srsNextDue[q.id];
      if (due !== undefined && due <= nowTs) srsDueCount++;
    }
    const accuracyPct = objSubmitted > 0 ? Math.round((objCorrect / objSubmitted) * 100) : null;
    return { doneCount, objSubmitted, objCorrect, accuracyPct, wrongCount, bookmarkCount, srsDueCount };
  }, [dataset.questions, practice, nowTs]);

  // Raw deck before type/diff filter (keeps type chip counts accurate)
  const rawDeck = useMemo<{ code: string; title: string; paperId: number; questions: StudyQuestion[] }>(() => {
    if (tab === 'papers') {
      const p = activePaper;
      if (!p) return { code: 'M01', title: '套卷刷题', paperId: 0, questions: [] };
      return {
        code: p.code,
        title: `${p.code} ${p.titleZh}`,
        paperId: p.id,
        questions: dataset.questions.filter((q) => q.paperId === p.id),
      };
    }
    if (tab === 'custom') {
      const qs = customSessionIds.map((id) => qById.get(id)).filter((x): x is StudyQuestion => Boolean(x));
      return {
        code: 'CUSTOM',
        title: customSessionTitle,
        paperId: -100,
        questions: qs,
      };
    }
    if (tab === 'wrong') {
      return {
        code: 'WRONG',
        title: '错题本重做队列',
        paperId: -200,
        questions: dataset.questions.filter((q) => isQuestionWrong(q, practice)),
      };
    }
    if (tab === 'bookmarks') {
      return {
        code: 'STAR',
        title: '收藏夹重点题队列',
        paperId: -300,
        questions: dataset.questions.filter((q) => Boolean(practice.bookmarkedKeys[q.id])),
      };
    }
    if (tab === 'srs') {
      const qs = dataset.questions
        .filter((q) => {
          const due = practice.srsNextDue[q.id];
          return due !== undefined && due <= nowTs;
        })
        .sort((a, b) => (practice.srsNextDue[a.id] || 0) - (practice.srsNextDue[b.id] || 0));
      return {
        code: 'SRS',
        title: 'SRS 间隔复习队列',
        paperId: -400,
        questions: qs,
      };
    }
    return { code: 'SEARCH', title: '全库检索', paperId: -500, questions: dataset.questions };
  }, [tab, activePaper, dataset.questions, customSessionIds, customSessionTitle, qById, practice, nowTs]);

  const deckTypeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const t of ALL_QUESTION_TYPES) counts[t] = 0;
    for (const q of rawDeck.questions) {
      counts[q.type] = (counts[q.type] || 0) + 1;
    }
    return counts;
  }, [rawDeck.questions]);

  const visibleQuestions = useMemo(() => {
    let pool = rawDeck.questions;
    if (tab === 'search') {
      const kw = searchText.trim().toLowerCase();
      if (kw) {
        pool = pool.filter(
          (q) =>
            q.id.toLowerCase().includes(kw) ||
            q.paperCode.toLowerCase().includes(kw) ||
            q.title.toLowerCase().includes(kw) ||
            q.stemMarkdown.toLowerCase().includes(kw) ||
            q.sectionTag.toLowerCase().includes(kw) ||
            q.proofNode.toLowerCase().includes(kw) ||
            q.provenance.some(
              (p) =>
                p.docTitle.toLowerCase().includes(kw) ||
                p.quote.toLowerCase().includes(kw) ||
                p.section.toLowerCase().includes(kw),
            ),
        );
      }
      if (sectionFilter !== 'ALL') {
        pool = pool.filter((q) => q.sectionTag === sectionFilter);
      }
    }
    if (typeFilter !== 'ALL') {
      pool = pool.filter((q) => q.type === typeFilter);
    }
    if (diffFilter !== 'ALL') {
      pool = pool.filter((q) => q.difficulty === diffFilter);
    }
    return pool;
  }, [rawDeck.questions, tab, searchText, sectionFilter, typeFilter, diffFilter]);

  const safeIndex = visibleQuestions.length > 0 ? Math.min(curIndex, visibleQuestions.length - 1) : 0;
  const currentQ = tab !== 'search' ? visibleQuestions[safeIndex] ?? null : null;

  // Keep curIndex in bounds when filters shrink list
  useEffect(() => {
    if (curIndex !== safeIndex) setCurIndex(safeIndex);
  }, [curIndex, safeIndex]);

  // Handle jump from ProofMapView or Ctrl+K search: land on exact paper + exact curIndex
  useEffect(() => {
    if (!jumpQuestionId) return;
    const targetQ = qById.get(jumpQuestionId);
    if (!targetQ) {
      onClearJump();
      return;
    }
    const paperQs = dataset.questions.filter((q) => q.paperId === targetQ.paperId);
    const targetIdx = Math.max(
      0,
      paperQs.findIndex((q) => q.id === targetQ.id),
    );
    setTab('papers');
    setActivePaperId(targetQ.paperId);
    setTypeFilter('ALL');
    setDiffFilter('ALL');
    setSectionFilter('ALL');
    setReturnToSearchActive(false);
    setLastSubmission(null);
    setCurIndex(targetIdx);
    showToast(`已定位至 ${targetQ.id} 第 ${targetIdx + 1} / ${paperQs.length} 题`);
    window.setTimeout(() => {
      quizTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
    onClearJump();
  }, [jumpQuestionId, qById, dataset.questions, onClearJump]);

  // Auto-generate initial custom drill when opening 「自由组卷」 with empty queue
  const handleGenerateCustomQuiz = (notify = true) => {
    const trackSet = new Set(customTracks.length > 0 ? customTracks : allTrackNames);
    const allowedPaperIds = new Set(dataset.papers.filter((p) => trackSet.has(p.track)).map((p) => p.id));
    let pool = dataset.questions.filter((q) => allowedPaperIds.has(q.paperId));
    if (customOnlyMcq) {
      pool = pool.filter((q) => isMcq(q));
    }
    if (customShuffle) {
      pool = randomShuffle(pool);
    }
    const picked = customCount > 0 ? pool.slice(0, customCount) : pool;
    const trackLabel =
      trackSet.size === allTrackNames.length ? '全赛道随机' : `${trackSet.size} 个专题赛道`;
    const title = `自由组卷 ${trackLabel} 共 ${picked.length} 题`;
    setCustomSessionIds(picked.map((q) => q.id));
    setCustomSessionTitle(title);
    setTypeFilter('ALL');
    setDiffFilter('ALL');
    setCurIndex(0);
    setLastSubmission(null);
    setReturnToSearchActive(false);
    if (notify) {
      showToast(`已生成新一轮组卷，共 ${picked.length} 题`);
    }
  };

  useEffect(() => {
    if (tab === 'custom' && customSessionIds.length === 0) {
      handleGenerateCustomQuiz(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // Countdown timer tick in exam mode
  useEffect(() => {
    if (mode !== 'exam' || !timerRunning) return;
    const id = window.setInterval(() => {
      setTimerRemainingSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setTimerRunning(false);
          autoSubmitRef.current();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [mode, timerRunning]);

  const currentOptionView = useMemo(() => {
    if (!currentQ || !isMcq(currentQ)) return null;
    const nonce = retryNonceMap[currentQ.id] || 0;
    return buildOptionView(currentQ, shuffleOpts, `${currentQ.id}-${sessionSalt}-${nonce}`);
  }, [currentQ, shuffleOpts, sessionSalt, retryNonceMap]);

  // Compute live answer-sheet stats for the visible queue
  const deckStats = useMemo(() => {
    let objTotal = 0;
    let objDone = 0;
    let objCorrect = 0;
    let objWrong = 0;
    let objPending = 0;
    let subjTotal = 0;
    let subjDone = 0;
    let subjMastered = 0;
    let subjFuzzy = 0;
    let subjMissed = 0;
    let subjUnrated = 0;
    const wrongIds: string[] = [];

    for (const q of visibleQuestions) {
      if (isMcq(q)) {
        objTotal++;
        const grade = getGradeResult(q, practice);
        const pickedLen = (practice.selectedOptions[q.id] || []).length;
        if (grade === 'correct') {
          objDone++;
          objCorrect++;
        } else if (grade === 'wrong') {
          objDone++;
          objWrong++;
          wrongIds.push(q.id);
        } else if (pickedLen > 0) {
          objPending++;
        }
      } else {
        subjTotal++;
        const r = practice.selfRatings[q.id];
        const hasDraft = (practice.selfDrafts[q.id]?.trim().length ?? 0) > 0;
        const isDone =
          Boolean(r) || Boolean(practice.doneKeys[q.id]) || hasDraft || Boolean(revealedKeys[q.id]);
        if (isDone) subjDone++;
        if (r === 'mastered') subjMastered++;
        else if (r === 'fuzzy') {
          subjFuzzy++;
          wrongIds.push(q.id);
        } else if (r === 'missed') {
          subjMissed++;
          wrongIds.push(q.id);
        } else if (isDone) {
          subjUnrated++;
        }
      }
    }

    const gradedCorrect = objCorrect + subjMastered;
    const gradedWrong = objWrong + subjMissed;
    const gradedFuzzy = subjFuzzy;
    const gradedTotal = gradedCorrect + gradedWrong + gradedFuzzy;
    const liveAccPct = gradedTotal > 0 ? Math.round((gradedCorrect / gradedTotal) * 100) : null;
    const totalDone = objDone + objPending + subjDone;

    return {
      objTotal,
      objDone,
      objCorrect,
      objWrong,
      objPending,
      subjTotal,
      subjDone,
      subjMastered,
      subjFuzzy,
      subjMissed,
      subjUnrated,
      gradedCorrect,
      gradedWrong,
      gradedFuzzy,
      liveAccPct,
      totalDone,
      wrongIds,
    };
  }, [visibleQuestions, practice, revealedKeys]);

  const handleToggleShuffle = () => {
    setShuffleOpts((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SHUFFLE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      showToast(next ? '已开启选择题选项自动乱序' : '已恢复原卷选项顺序');
      return next;
    });
  };

  const handleSelectOption = (q: StudyQuestion, origKey: string) => {
    if (practice.submittedKeys[q.id]) return;
    onChangePractice((prev) => {
      const prevPicked = prev.selectedOptions[q.id] || [];
      let nextPicked: string[];
      if (q.type === '单选题') {
        nextPicked = [origKey];
      } else {
        nextPicked = prevPicked.includes(origKey)
          ? prevPicked.filter((k) => k !== origKey)
          : [...prevPicked, origKey].sort();
      }

      const nextState: PracticeState = {
        ...prev,
        selectedOptions: { ...prev.selectedOptions, [q.id]: nextPicked },
      };

      if (mode === 'instant' && q.type === '单选题') {
        const correct = arraysEqualAsSets(nextPicked, q.answerKeys);
        const srs = computeNextSrsDue(correct ? 'correct' : 'wrong', prev.srsStreak[q.id] || 0);
        nextState.submittedKeys = { ...prev.submittedKeys, [q.id]: true };
        nextState.doneKeys = { ...prev.doneKeys, [q.id]: true };
        nextState.srsNextDue = { ...prev.srsNextDue, [q.id]: srs.nextDue };
        nextState.srsStreak = { ...prev.srsStreak, [q.id]: srs.nextStreak };
        nextState.attemptHistory = {
          ...prev.attemptHistory,
          [q.id]: [
            { ts: Date.now(), mode: 'instant', selected: nextPicked, isCorrect: correct },
            ...(prev.attemptHistory[q.id] || []),
          ],
        };
      }
      return nextState;
    });
  };

  const handleSubmitSingleMcq = (q: StudyQuestion) => {
    const picked = practice.selectedOptions[q.id] || [];
    if (picked.length === 0) return;
    const correct = arraysEqualAsSets(picked, q.answerKeys);
    onChangePractice((prev) => {
      const srs = computeNextSrsDue(correct ? 'correct' : 'wrong', prev.srsStreak[q.id] || 0);
      return {
        ...prev,
        submittedKeys: { ...prev.submittedKeys, [q.id]: true },
        doneKeys: { ...prev.doneKeys, [q.id]: true },
        srsNextDue: { ...prev.srsNextDue, [q.id]: srs.nextDue },
        srsStreak: { ...prev.srsStreak, [q.id]: srs.nextStreak },
        attemptHistory: {
          ...prev.attemptHistory,
          [q.id]: [
            { ts: Date.now(), mode, selected: picked, isCorrect: correct },
            ...(prev.attemptHistory[q.id] || []),
          ],
        },
      };
    });
  };

  const handleRateOpen = (q: StudyQuestion, rating: SelfRating) => {
    setRevealedKeys((r) => ({ ...r, [q.id]: true }));
    onChangePractice((prev) => {
      const outcome = rating === 'mastered' ? 'correct' : rating === 'fuzzy' ? 'fuzzy' : 'wrong';
      const srs = computeNextSrsDue(outcome, prev.srsStreak[q.id] || 0);
      return {
        ...prev,
        selfRatings: { ...prev.selfRatings, [q.id]: rating },
        doneKeys: { ...prev.doneKeys, [q.id]: true },
        srsNextDue: { ...prev.srsNextDue, [q.id]: srs.nextDue },
        srsStreak: { ...prev.srsStreak, [q.id]: srs.nextStreak },
        attemptHistory: {
          ...prev.attemptHistory,
          [q.id]: [
            { ts: Date.now(), mode, selfRating: rating },
            ...(prev.attemptHistory[q.id] || []),
          ],
        },
      };
    });
  };

  const handleResetSingleQuestion = (q: StudyQuestion) => {
    onChangePractice((prev) => {
      const nextDone = { ...prev.doneKeys };
      const nextSel = { ...prev.selectedOptions };
      const nextSub = { ...prev.submittedKeys };
      const nextRate = { ...prev.selfRatings };
      delete nextDone[q.id];
      delete nextSel[q.id];
      delete nextSub[q.id];
      delete nextRate[q.id];
      return {
        ...prev,
        doneKeys: nextDone,
        selectedOptions: nextSel,
        submittedKeys: nextSub,
        selfRatings: nextRate,
      };
    });
    setRevealedKeys((prev) => {
      const next = { ...prev };
      delete next[q.id];
      return next;
    });
    setRetryNonceMap((prev) => ({ ...prev, [q.id]: (prev[q.id] || 0) + 1 }));
    showToast(`已重置 ${q.id} 作答状态`);
  };

  const handleSubmitCurrentDeck = () => {
    if (visibleQuestions.length === 0) return;
    const elapsed = mode === 'exam' ? Math.max(1, timerDurationMin * 60 - timerRemainingSec) : null;
    setTimerRunning(false);

    let objCorrect = 0;
    let objTotal = 0;
    let openMastered = 0;
    let openRated = 0;
    const wrongIds: string[] = [];

    for (const q of visibleQuestions) {
      if (isMcq(q)) {
        objTotal++;
        const picked = practice.selectedOptions[q.id] || [];
        const ok = arraysEqualAsSets(picked, q.answerKeys);
        if (ok) {
          objCorrect++;
        } else {
          wrongIds.push(q.id);
        }
      } else {
        const rt = practice.selfRatings[q.id];
        if (rt) {
          openRated++;
          if (rt === 'mastered') openMastered++;
          else wrongIds.push(q.id);
        }
      }
    }

    const denom = objTotal + openRated;
    const num = objCorrect + openMastered;
    const acc = denom > 0 ? Math.round((num / denom) * 100) : 0;
    const record: PaperSubmission = {
      id: `sub-${Date.now()}`,
      paperId: rawDeck.paperId,
      paperCode: rawDeck.code,
      paperTitle: rawDeck.title,
      ts: Date.now(),
      objectiveCorrect: objCorrect,
      objectiveTotal: objTotal,
      openMastered,
      openRated,
      accuracyPct: acc,
      wrongQuestionIds: wrongIds,
    };

    onChangePractice((prev) => {
      const nextSub = { ...prev.submittedKeys };
      const nextDone = { ...prev.doneKeys };
      const nextDue = { ...prev.srsNextDue };
      const nextStreak = { ...prev.srsStreak };

      for (const q of visibleQuestions) {
        if (isMcq(q)) {
          const picked = prev.selectedOptions[q.id] || [];
          nextSub[q.id] = true;
          if (picked.length > 0) nextDone[q.id] = true;
          const ok = arraysEqualAsSets(picked, q.answerKeys);
          const srs = computeNextSrsDue(ok ? 'correct' : 'wrong', prev.srsStreak[q.id] || 0);
          nextDue[q.id] = srs.nextDue;
          nextStreak[q.id] = srs.nextStreak;
        }
      }

      return {
        ...prev,
        submittedKeys: nextSub,
        doneKeys: nextDone,
        srsNextDue: nextDue,
        srsStreak: nextStreak,
        paperSubmissions: [...prev.paperSubmissions, record],
      };
    });

    const rev: Record<string, boolean> = {};
    for (const q of visibleQuestions) rev[q.id] = true;
    setRevealedKeys((prev) => ({ ...prev, ...rev }));
    setLastSubmission(record);
    setLastElapsedSec(elapsed);
    showToast(`已结算本轮成绩，综合正确率 ${record.accuracyPct}%`);
    window.setTimeout(() => {
      quizTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };
  autoSubmitRef.current = handleSubmitCurrentDeck;

  const handleResetCurrentDeck = () => {
    if (visibleQuestions.length === 0) return;
    const ids = new Set(visibleQuestions.map((q) => q.id));
    onChangePractice((prev) => {
      const prune = <T,>(rec: Record<string, T>) => {
        const next: Record<string, T> = {};
        for (const [k, v] of Object.entries(rec)) {
          if (!ids.has(k)) next[k] = v;
        }
        return next;
      };
      return {
        ...prev,
        doneKeys: prune(prev.doneKeys),
        selectedOptions: prune(prev.selectedOptions),
        submittedKeys: prune(prev.submittedKeys),
        selfRatings: prune(prev.selfRatings),
      };
    });
    setRevealedKeys((prev) => {
      const next = { ...prev };
      ids.forEach((id) => delete next[id]);
      return next;
    });
    setLastSubmission(null);
    setCurIndex(0);
    showToast(`已清空当前队列 ${ids.size} 题作答，可重新刷题`);
  };

  const handleDrillWrongIds = (ids: string[], label: string) => {
    const valid = ids.filter((id) => qById.has(id));
    if (valid.length === 0) return;
    // Unlock those questions so user can redo cleanly
    const idSet = new Set(valid);
    onChangePractice((prev) => {
      const prune = <T,>(rec: Record<string, T>) => {
        const next: Record<string, T> = {};
        for (const [k, v] of Object.entries(rec)) {
          if (!idSet.has(k)) next[k] = v;
        }
        return next;
      };
      return {
        ...prev,
        selectedOptions: prune(prev.selectedOptions),
        submittedKeys: prune(prev.submittedKeys),
        selfRatings: prune(prev.selfRatings),
      };
    });
    setCustomSessionIds(valid);
    setCustomSessionTitle(label);
    setTab('custom');
    setTypeFilter('ALL');
    setDiffFilter('ALL');
    setCurIndex(0);
    setLastSubmission(null);
    setReturnToSearchActive(false);
    showToast(`已载入错题专练队列，共 ${valid.length} 题`);
  };

  const handleJumpFromSearch = (q: StudyQuestion) => {
    const paperQs = dataset.questions.filter((item) => item.paperId === q.paperId);
    const idx = Math.max(
      0,
      paperQs.findIndex((item) => item.id === q.id),
    );
    setTab('papers');
    setActivePaperId(q.paperId);
    setTypeFilter('ALL');
    setDiffFilter('ALL');
    setCurIndex(idx);
    setLastSubmission(null);
    setReturnToSearchActive(true);
    window.setTimeout(() => {
      quizTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify(practice, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `uav-safety-study-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    showToast('已导出本地刷题进度备份文件');
  };

  const handleImportBackup: React.ChangeEventHandler<HTMLInputElement> = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Partial<PracticeState>;
        onChangePractice((prev) => ({ ...prev, ...parsed }));
        showToast('已导入本地刷题进度备份');
      } catch {
        showToast('备份文件格式无效，导入失败');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const openProvenance = (anchor: ProvenanceAnchor, initialMode: 'clip' | 'full') => {
    onOpenDrawer({
      docId: anchor.docId,
      page: anchor.page,
      x0: anchor.x0,
      y0: anchor.y0,
      x1: anchor.x1,
      y1: anchor.y1,
      highlights: anchor.highlights,
      initialMode,
      role: anchor.role,
      section: anchor.section,
      whyRelevant: anchor.whyRelevant,
      quote: anchor.quote,
      highlightPhrase: anchor.highlightPhrase,
    });
  };

  const goPrevQuestion = () => {
    setCurIndex((i) => Math.max(0, i - 1));
    setHistoryExpandedId(null);
  };

  const goNextQuestion = () => {
    setCurIndex((i) => Math.min(visibleQuestions.length - 1, i + 1));
    setHistoryExpandedId(null);
  };

  // Keyboard shortcuts matching ds-exam-studio: ArrowLeft / ArrowRight + A-E / 1-5
  useEffect(() => {
    if (tab === 'search' || !currentQ) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurIndex((i) => Math.max(0, i - 1));
        setHistoryExpandedId(null);
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setCurIndex((i) => Math.min(visibleQuestions.length - 1, i + 1));
        setHistoryExpandedId(null);
        return;
      }

      if (currentOptionView && !practice.submittedKeys[currentQ.id]) {
        const upper = e.key.toUpperCase();
        const numMap: Record<string, number> = { '1': 0, '2': 1, '3': 2, '4': 3, '5': 4 };
        let origKey: string | null = null;
        if (currentOptionView.displayToOrig[upper]) {
          origKey = currentOptionView.displayToOrig[upper];
        } else if (e.key in numMap) {
          const entry = currentOptionView.entries[numMap[e.key]];
          if (entry) origKey = entry.originalKey;
        }
        if (origKey) {
          e.preventDefault();
          handleSelectOption(currentQ, origKey);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, currentQ, currentOptionView, visibleQuestions.length, practice.submittedKeys, mode]);

  const recentSubmissions = practice.paperSubmissions.slice(-10);
  const mcqTotalCount =
    (dataset.summary.typeCounts['单选题'] || 0) + (dataset.summary.typeCounts['多选题'] || 0);
  const openTotalCount =
    (dataset.summary.typeCounts['推导证明题'] || 0) + (dataset.summary.typeCounts['开放补测题'] || 0);

  const renderAnswerSheet = (onSelectCell?: () => void) => {
    const totalPct =
      visibleQuestions.length > 0
        ? Math.round((deckStats.totalDone / visibleQuestions.length) * 100)
        : 0;

    return (
      <div className="sheet-card">
        <div className="sheet-card__head">
          <div>
            <strong>答题卡</strong>
            <span className="sheet-card__sub num">
              {rawDeck.code} | 共 {visibleQuestions.length} 题
            </span>
          </div>
          {visibleQuestions.length > 0 && (
            <span className="badge badge--accent num">
              已做 {deckStats.totalDone}/{visibleQuestions.length}
            </span>
          )}
        </div>

        {/* Live Accuracy Strip */}
        {visibleQuestions.length > 0 && (
          <div className="sheet-live-acc num" aria-label="当前套卷实时正确率">
            <span className="sheet-live-acc__ok">对 {deckStats.gradedCorrect}</span>
            <span>|</span>
            <span className="sheet-live-acc__err">错 {deckStats.gradedWrong}</span>
            {deckStats.gradedFuzzy > 0 && (
              <>
                <span>|</span>
                <span className="sheet-live-acc__fuzzy">模糊 {deckStats.gradedFuzzy}</span>
              </>
            )}
            <strong
              className={
                deckStats.liveAccPct === null
                  ? 'sheet-live-acc__pct'
                  : deckStats.liveAccPct >= 80
                    ? 'sheet-live-acc__pct sheet-live-acc__pct--good'
                    : deckStats.liveAccPct >= 60
                      ? 'sheet-live-acc__pct sheet-live-acc__pct--mid'
                      : 'sheet-live-acc__pct sheet-live-acc__pct--bad'
              }
            >
              实时 {deckStats.liveAccPct !== null ? `${deckStats.liveAccPct}%` : '—'}
            </strong>
          </div>
        )}

        {/* Progress Bar + Breakdown */}
        {visibleQuestions.length > 0 && (
          <div className="sheet-progress">
            <div className="mini-progress">
              <span className="mini-progress__fill" style={{ width: `${totalPct}%` }} />
            </div>
            <div className="sheet-progress__meta num">
              {deckStats.objTotal > 0 && (
                <span>
                  选择 {deckStats.objDone + deckStats.objPending}/{deckStats.objTotal}
                  {deckStats.objDone > 0 || deckStats.objPending > 0
                    ? ` | 对 ${deckStats.objCorrect} 错 ${deckStats.objWrong}${deckStats.objPending > 0 ? ` 待交 ${deckStats.objPending}` : ''}`
                    : ''}
                </span>
              )}
              {deckStats.subjTotal > 0 && (
                <span>
                  解答 {deckStats.subjDone}/{deckStats.subjTotal}
                  {deckStats.subjDone > 0
                    ? ` | 掌握 ${deckStats.subjMastered} 模糊 ${deckStats.subjFuzzy} 不会 ${deckStats.subjMissed}${deckStats.subjUnrated > 0 ? ` 待评 ${deckStats.subjUnrated}` : ''}`
                    : ''}
                </span>
              )}
            </div>
          </div>
        )}

        {/* 5-Column Question Number Grid */}
        <div className="sheet-grid" role="list" aria-label="题号快速跳转网格">
          {visibleQuestions.map((q, idx) => {
            const obj = isMcq(q);
            const grade = getGradeResult(q, practice);
            const picked = (practice.selectedOptions[q.id]?.length ?? 0) > 0;
            const rating = practice.selfRatings[q.id];
            const hasDraft = (practice.selfDrafts[q.id]?.trim().length ?? 0) > 0;
            const isViewed = Boolean(revealedKeys[q.id]);
            const isSubjDoneRaw = !obj && (Boolean(practice.doneKeys[q.id]) || hasDraft || isViewed);

            const isOk = grade === 'correct' || rating === 'mastered';
            const isWrong = grade === 'wrong' || rating === 'missed';
            const isFuzzy = !isOk && !isWrong && rating === 'fuzzy';
            const isSubjDone = !isOk && !isWrong && !isFuzzy && isSubjDoneRaw;
            const isPending = !isOk && !isWrong && !isFuzzy && !isSubjDone && picked;
            const isCurrent = idx === safeIndex;
            const isStarred = Boolean(practice.bookmarkedKeys[q.id]);

            let cls = 'sheet-cell num';
            if (isCurrent) cls += ' sheet-cell--active';
            if (isOk) cls += ' sheet-cell--ok';
            else if (isWrong) cls += ' sheet-cell--wrong';
            else if (isFuzzy) cls += ' sheet-cell--fuzzy';
            else if (isSubjDone) cls += ' sheet-cell--done';
            else if (isPending) cls += ' sheet-cell--picked';

            const statusLabel = isOk
              ? obj
                ? '正确'
                : '已掌握'
              : isWrong
                ? obj
                  ? '错误'
                  : '不会'
                : isFuzzy
                  ? '有点模糊'
                  : isSubjDone
                    ? hasDraft
                      ? '已写草稿'
                      : '已看解析'
                    : isPending
                      ? '已选待交'
                      : '未作答';

            return (
              <button
                key={q.id}
                type="button"
                role="listitem"
                className={cls}
                aria-current={isCurrent ? 'step' : undefined}
                aria-label={`第 ${idx + 1} 题 ${q.id} ${q.type} ${statusLabel}`}
                title={`第 ${idx + 1} 题 ${q.id} | ${q.type} | ${statusLabel}`}
                onClick={() => {
                  setCurIndex(idx);
                  setHistoryExpandedId(null);
                  onSelectCell?.();
                }}
              >
                <span>{idx + 1}</span>
                {isOk && <Check size={10} className="sheet-cell__mark" aria-hidden="true" />}
                {isWrong && <X size={10} className="sheet-cell__mark" aria-hidden="true" />}
                {isFuzzy && (
                  <span className="sheet-cell__glyph" aria-hidden="true">
                    ~
                  </span>
                )}
                {isSubjDone && (
                  <span className="sheet-cell__glyph" aria-hidden="true">
                    ✎
                  </span>
                )}
                {isPending && <span className="sheet-cell__dot" aria-hidden="true" />}
                {isStarred && (
                  <Star
                    size={9}
                    fill="currentColor"
                    className="sheet-cell__star"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Legend */}
        <div className="sheet-legend" aria-label="答题卡图例">
          <span className="sheet-legend__item">
            <span className="sheet-legend__dot sheet-legend__dot--ok">✓</span>正确/掌握
          </span>
          <span className="sheet-legend__item">
            <span className="sheet-legend__dot sheet-legend__dot--wrong">✕</span>错误/不会
          </span>
          <span className="sheet-legend__item">
            <span className="sheet-legend__dot sheet-legend__dot--fuzzy">~</span>模糊
          </span>
          <span className="sheet-legend__item">
            <span className="sheet-legend__dot sheet-legend__dot--done">✎</span>已作答
          </span>
          <span className="sheet-legend__item">
            <span className="sheet-legend__dot sheet-legend__dot--picked">•</span>待交
          </span>
          <span className="sheet-legend__item">
            <span className="sheet-legend__dot sheet-legend__dot--cur" />当前
          </span>
        </div>

        {/* Sheet Actions */}
        <div className="sheet-actions">
          <button
            type="button"
            className="btn btn--primary btn--full"
            disabled={visibleQuestions.length === 0}
            onClick={() => {
              handleSubmitCurrentDeck();
              onSelectCell?.();
            }}
          >
            <Send size={14} aria-hidden="true" />
            <span>{mode === 'exam' ? '整卷交卷并计分' : '结算并记入历次正确率'}</span>
          </button>

          {deckStats.wrongIds.length > 0 && (
            <button
              type="button"
              className="btn btn--accent-outline btn--full"
              onClick={() => {
                handleDrillWrongIds(
                  deckStats.wrongIds,
                  `错题专练 ${rawDeck.code} 共 ${deckStats.wrongIds.length} 题`,
                );
                onSelectCell?.();
              }}
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>重做本队列错题 {deckStats.wrongIds.length} 题</span>
            </button>
          )}

          <button
            type="button"
            className="btn btn--secondary btn--full"
            disabled={visibleQuestions.length === 0}
            onClick={() => {
              handleResetCurrentDeck();
              onSelectCell?.();
            }}
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>清空当前队列作答重刷</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="bank-layout">
      {/* 1. DS 5-Card Architectural KPI Strip */}
      <section className="optics-kpi-grid" aria-label="题库与练习进度概览">
        <div className="optics-kpi-card">
          <span className="optics-kpi-card__label">全文献题库规模</span>
          <strong className="optics-kpi-card__val num">{dataset.summary.totalQuestions}</strong>
          <span className="optics-kpi-card__sub">
            {dataset.summary.totalPapers} 套专题文献 | 选择 {mcqTotalCount} / 解答 {openTotalCount}
          </span>
        </div>
        <div className="optics-kpi-card">
          <span className="optics-kpi-card__label">已练习进度</span>
          <strong className="optics-kpi-card__val num">
            {stats.doneCount} / {dataset.summary.totalQuestions}
          </strong>
          <span className="optics-kpi-card__sub">
            总体完成率 {Math.round((stats.doneCount / Math.max(1, dataset.summary.totalQuestions)) * 100)}%
          </span>
        </div>
        <div className="optics-kpi-card">
          <span className="optics-kpi-card__label">客观题正确率</span>
          <strong className="optics-kpi-card__val num">
            {stats.accuracyPct !== null ? `${stats.accuracyPct}%` : '—'}
          </strong>
          <span className="optics-kpi-card__sub">
            已判 {stats.objSubmitted} 题 | 答对 {stats.objCorrect} 题
          </span>
        </div>
        <div className="optics-kpi-card">
          <span className="optics-kpi-card__label">错题与间隔复习</span>
          <strong className="optics-kpi-card__val num">{stats.wrongCount}</strong>
          <span className="optics-kpi-card__sub">
            SRS 到期 {stats.srsDueCount} 题 | 收藏 {stats.bookmarkCount} 题
          </span>
        </div>
        <div className="optics-kpi-card">
          <span className="optics-kpi-card__label">原文高亮截图定位</span>
          <strong className="optics-kpi-card__val num">{dataset.summary.totalProvenanceLinks}</strong>
          <span className="optics-kpi-card__sub">
            覆盖 {dataset.summary.uniqueDocsCited} 份 PDF 共 {dataset.summary.totalPages} 页
          </span>
        </div>
      </section>

      {/* Optional Accuracy Trend & Submission History Drawer Panel */}
      {showDashboard && (
        <section className="dashboard-panel" aria-label="历次交卷正确率走势">
          <div className="trend-panel__head">
            <span className="trend-panel__title">历次交卷正确率走势与记录</span>
            <span className="num trend-panel__meta">
              累计交卷 {practice.paperSubmissions.length} 次
            </span>
          </div>
          {recentSubmissions.length === 0 ? (
            <p className="paper-dossier-sub">
              完成一轮刷题后点击右侧答题卡的「结算并记入历次正确率」，这里会记录每轮成绩走势与错题重刷入口。
            </p>
          ) : (
            <>
              <svg className="trend-svg" viewBox="0 0 640 96" role="img" aria-label="历次交卷正确率折线图">
                <line x1="30" y1="16" x2="618" y2="16" stroke="var(--color-border)" strokeDasharray="3 3" />
                <line x1="30" y1="48" x2="618" y2="48" stroke="var(--color-border)" strokeDasharray="3 3" />
                <line x1="30" y1="80" x2="618" y2="80" stroke="var(--color-border)" />
                <text x="4" y="20" className="trend-axis mono">
                  100
                </text>
                <text x="10" y="52" className="trend-axis mono">
                  50
                </text>
                <text x="16" y="84" className="trend-axis mono">
                  0
                </text>
                {recentSubmissions.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="var(--color-accent)"
                    strokeWidth="2"
                    points={recentSubmissions
                      .map((s, i) => {
                        const x = 48 + (i * 556) / Math.max(1, recentSubmissions.length - 1);
                        const y = 80 - (s.accuracyPct / 100) * 64;
                        return `${x},${y}`;
                      })
                      .join(' ')}
                  />
                )}
                {recentSubmissions.map((s, i) => {
                  const x =
                    recentSubmissions.length === 1
                      ? 326
                      : 48 + (i * 556) / Math.max(1, recentSubmissions.length - 1);
                  const y = 80 - (s.accuracyPct / 100) * 64;
                  return (
                    <g key={s.id}>
                      <circle cx={x} cy={y} r="4" fill="var(--color-accent)" />
                      <text x={x} y={y - 8} textAnchor="middle" className="trend-val mono">
                        {s.paperCode} {s.accuracyPct}%
                      </text>
                    </g>
                  );
                })}
              </svg>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>时间</th>
                      <th>套卷或组卷</th>
                      <th>客观题</th>
                      <th>解答自评</th>
                      <th>正确率</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...practice.paperSubmissions].reverse().slice(0, 8).map((sub) => (
                      <tr key={sub.id}>
                        <td className="num">{formatTime(sub.ts)}</td>
                        <td>
                          <strong>{sub.paperTitle}</strong>
                        </td>
                        <td className="num">
                          {sub.objectiveCorrect}/{sub.objectiveTotal}
                        </td>
                        <td className="num">
                          {sub.openMastered}/{sub.openRated}
                        </td>
                        <td>
                          <span
                            className={
                              sub.accuracyPct >= 80
                                ? 'badge badge--success num'
                                : sub.accuracyPct >= 60
                                  ? 'badge badge--warning num'
                                  : 'badge badge--error num'
                            }
                          >
                            {sub.accuracyPct}%
                          </span>
                        </td>
                        <td>
                          {sub.wrongQuestionIds.length > 0 ? (
                            <button
                              type="button"
                              className="btn btn--secondary btn--xs"
                              onClick={() =>
                                handleDrillWrongIds(
                                  sub.wrongQuestionIds,
                                  `重刷错题 ${sub.paperCode} 共 ${sub.wrongQuestionIds.length} 题`,
                                )
                              }
                            >
                              重刷 {sub.wrongQuestionIds.length} 错题
                            </button>
                          ) : (
                            <span className="section-hint">全对</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {/* 2. Unified Framed Sub-Tab & Control Bar (DS layout) */}
      <section className="optics-bank-toolbar" ref={quizTopRef} aria-label="刷题模式与操作栏">
        <div className="optics-subtab-bar" role="tablist" aria-label="题库刷题模式">
          {(
            [
              ['papers', '按套卷刷题', dataset.summary.totalPapers, Layers],
              ['custom', '自由组卷', customSessionIds.length > 0 ? customSessionIds.length : null, Shuffle],
              ['wrong', '错题本', stats.wrongCount, XCircle],
              ['bookmarks', '收藏夹', stats.bookmarkCount, Bookmark],
              ['srs', 'SRS 复习', stats.srsDueCount, Sparkles],
              ['search', '全库检索', dataset.summary.totalQuestions, FileSearch],
            ] as Array<[BankTab, string, number | null, typeof Layers]>
          ).map(([id, label, count, IconComp]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={tab === id ? 'optics-subtab optics-subtab--active' : 'optics-subtab'}
              onClick={() => {
                setTab(id);
                setReturnToSearchActive(false);
                if (id !== 'search') {
                  setTypeFilter('ALL');
                  setDiffFilter('ALL');
                  setCurIndex(0);
                  setLastSubmission(null);
                }
              }}
            >
              <IconComp size={14} aria-hidden="true" />
              <span>{label}</span>
              {count !== null && <span className="optics-pill-num num">{count}</span>}
            </button>
          ))}
        </div>

        <div className="optics-toolbar-right">
          {tab !== 'search' && (
            <div className="segmented" role="group" aria-label="判分模式">
              <button
                type="button"
                className={mode === 'instant' ? 'segmented__btn segmented__btn--active' : 'segmented__btn'}
                aria-pressed={mode === 'instant'}
                onClick={() => {
                  setMode('instant');
                  setTimerRunning(false);
                }}
              >
                即时判题
              </button>
              <button
                type="button"
                className={mode === 'exam' ? 'segmented__btn segmented__btn--active' : 'segmented__btn'}
                aria-pressed={mode === 'exam'}
                onClick={() => setMode('exam')}
              >
                整卷交卷
              </button>
            </div>
          )}

          <button
            type="button"
            className={evidenceMode === 'always' ? 'btn btn--primary btn--sm' : 'btn btn--secondary btn--sm'}
            onClick={() => setEvidenceMode((m) => (m === 'always' ? 'after' : 'always'))}
            title="切换题下原文高亮截图的显示时机"
          >
            {evidenceMode === 'always' ? <Eye size={14} aria-hidden="true" /> : <EyeOff size={14} aria-hidden="true" />}
            <span>{evidenceMode === 'always' ? '原文截图常驻' : '答后显截图'}</span>
          </button>

          <button
            type="button"
            className={showDashboard ? 'btn btn--primary btn--sm' : 'btn btn--secondary btn--sm'}
            onClick={() => setShowDashboard((v) => !v)}
          >
            <TrendingUp size={14} aria-hidden="true" />
            <span>{showDashboard ? '收起走势' : `走势 ${practice.paperSubmissions.length}`}</span>
          </button>

          <button type="button" className="btn btn--secondary btn--sm" onClick={handleExportBackup}>
            <Download size={14} aria-hidden="true" />
            <span>导出进度</span>
          </button>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={() => importInputRef.current?.click()}
          >
            <Upload size={14} aria-hidden="true" />
            <span>导入进度</span>
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json"
            style={{ display: 'none' }}
            onChange={handleImportBackup}
          />
        </div>
      </section>

      {/* 3. Collapsible Architectural Paper Selector Bar (Default Collapsed so Question + Answer Sheet sit Above the Fold) */}
      {tab === 'papers' && activePaper && (
        <section className="optics-paper-panel" aria-label="套卷切换与文献目录">
          <div className="optics-paper-bar">
            <div className="paper-picker-nav">
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                disabled={activePaperIndex <= 0}
                onClick={() => {
                  const prev = dataset.papers[activePaperIndex - 1];
                  if (!prev) return;
                  setActivePaperId(prev.id);
                  setTypeFilter('ALL');
                  setDiffFilter('ALL');
                  setCurIndex(0);
                  setLastSubmission(null);
                }}
              >
                <ArrowLeft size={14} aria-hidden="true" />
                <span>上一套</span>
              </button>

              <select
                aria-label="选择专题或文献套卷"
                className="paper-picker-select"
                value={activePaper.id}
                onChange={(e) => {
                  setActivePaperId(Number(e.target.value));
                  setTypeFilter('ALL');
                  setDiffFilter('ALL');
                  setCurIndex(0);
                  setLastSubmission(null);
                }}
              >
                {dataset.papers.map((p) => {
                  const pqs = dataset.questions.filter((q) => q.paperId === p.id);
                  const done = pqs.filter((q) => practice.doneKeys[q.id]).length;
                  return (
                    <option key={p.id} value={p.id}>
                      {p.code} {p.titleZh} [{done}/{p.questionCount} 题]
                    </option>
                  );
                })}
              </select>

              <button
                type="button"
                className="btn btn--secondary btn--sm"
                disabled={activePaperIndex >= dataset.papers.length - 1}
                onClick={() => {
                  const next = dataset.papers[activePaperIndex + 1];
                  if (!next) return;
                  setActivePaperId(next.id);
                  setTypeFilter('ALL');
                  setDiffFilter('ALL');
                  setCurIndex(0);
                  setLastSubmission(null);
                }}
              >
                <span>下一套</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>

            <div className="btn-group">
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() =>
                  onOpenDrawer({
                    docId: activePaper.docId,
                    page: 1,
                    initialMode: 'full',
                    role: inferDocRole(activePaper.docId),
                    section: activePaper.titleZh,
                  })
                }
              >
                <FileText size={14} aria-hidden="true" />
                <span>查看原卷 PDF</span>
              </button>

              <button
                type="button"
                className={paperGridOpen ? 'btn btn--primary btn--sm' : 'btn btn--secondary btn--sm'}
                onClick={() => setPaperGridOpen((v) => !v)}
              >
                <Grid2x2 size={14} aria-hidden="true" />
                <span>
                  {paperGridOpen ? '收起套卷网格' : `展开 ${dataset.papers.length} 套卷网格`}
                </span>
              </button>
            </div>
          </div>

          {/* Concise Active Module Strip */}
          <div className="paper-dossier-strip">
            <div className="paper-dossier-meta">
              <p className="paper-dossier-title">
                {activePaper.code} {activePaper.titleZh} | {activePaper.authors} | {activePaper.venue}{' '}
                {activePaper.year}
              </p>
              <p className="paper-dossier-sub">{activePaper.coreTakeaway}</p>
            </div>
            {activePaper.proofOutline.length > 0 && (
              <div className="paper-outline-inline">
                {activePaper.proofOutline.slice(0, 4).map((node, idx) => (
                  <button
                    key={`${activePaper.code}-out-${idx}`}
                    type="button"
                    className="outline-pill"
                    title={node.summary}
                    onClick={() =>
                      onOpenDrawer({
                        docId: activePaper.docId,
                        page: node.page,
                        initialMode: 'full',
                        role: inferDocRole(activePaper.docId),
                        section: node.label,
                        whyRelevant: node.summary,
                      })
                    }
                  >
                    <span>{node.label}</span>
                    <span className="outline-pill__pg num">p.{node.page}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Expanded 85-Paper Grid */}
          {paperGridOpen && (
            <>
              <div className="paper-browser__head">
                <div className="track-bar">
                  <button
                    type="button"
                    className={activeTrack === 'ALL' ? 'chip chip--active' : 'chip'}
                    onClick={() => setActiveTrack('ALL')}
                  >
                    全部 {dataset.papers.length} 套
                  </button>
                  {dataset.summary.tracks.map((tr) => (
                    <button
                      key={tr.name}
                      type="button"
                      className={activeTrack === tr.name ? 'chip chip--active' : 'chip'}
                      onClick={() => setActiveTrack(tr.name)}
                    >
                      <span>{tr.name}</span>
                      <span className="chip__count num">{tr.count}</span>
                    </button>
                  ))}
                </div>
                <div className="paper-filter-box">
                  <Search size={13} aria-hidden="true" />
                  <input
                    type="search"
                    className="paper-filter-input"
                    placeholder="按编号、作者或标题筛选套卷…"
                    value={paperFilterText}
                    onChange={(e) => setPaperFilterText(e.target.value)}
                  />
                </div>
              </div>

              <div className="optics-paper-grid" role="list" aria-label="全部套卷网格">
                {filteredPapers.map((paper) => {
                  const pqs = dataset.questions.filter((q) => q.paperId === paper.id);
                  const done = pqs.filter((q) => practice.doneKeys[q.id]).length;
                  const pct = Math.round((done / Math.max(1, pqs.length)) * 100);
                  const isActive = paper.id === activePaper.id;
                  return (
                    <button
                      key={paper.id}
                      type="button"
                      role="listitem"
                      className={
                        isActive ? 'optics-paper-card optics-paper-card--active' : 'optics-paper-card'
                      }
                      onClick={() => {
                        setActivePaperId(paper.id);
                        setTypeFilter('ALL');
                        setDiffFilter('ALL');
                        setCurIndex(0);
                        setLastSubmission(null);
                        setPaperGridOpen(false);
                      }}
                    >
                      <div className="optics-paper-card__top">
                        <span className="optics-paper-card__code num">{paper.code}</span>
                        <span className="optics-paper-card__tag num">
                          {paper.year} / {paper.pages}p
                        </span>
                      </div>
                      <strong className="optics-paper-card__title">{paper.titleZh}</strong>
                      <p className="optics-paper-card__sub">
                        {paper.authors} | {paper.venue}
                      </p>
                      <div className="optics-paper-card__foot num">
                        <span>
                          {done}/{paper.questionCount} 题 | 选 {paper.mcqCount} 简 {paper.openCount}
                        </span>
                        <span>{pct}%</span>
                      </div>
                      <div className="optics-paper-card__bar">
                        <div className="optics-paper-card__fill" style={{ width: `${pct}%` }} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}

      {/* 4. Custom Quiz Generator Panel (自由组卷) */}
      {tab === 'custom' && (
        <section className="custom-gen-card" aria-label="自由组卷参数设置">
          <div className="custom-gen-card__head">
            <h3 className="custom-gen-card__title">自由组卷冲刺配置</h3>
            <div className="btn-group">
              <button
                type="button"
                className="btn btn--secondary btn--xs"
                onClick={() => setCustomTracks(allTrackNames)}
              >
                全选 {allTrackNames.length} 个赛道
              </button>
              <button
                type="button"
                className="btn btn--secondary btn--xs"
                onClick={() => setCustomTracks([allTrackNames[0]])}
              >
                仅选主论文拆解
              </button>
            </div>
          </div>

          <div className="custom-gen-card__chips" role="group" aria-label="选择组卷专题赛道">
            {dataset.summary.tracks.map((tr) => {
              const selected = customTracks.includes(tr.name);
              return (
                <button
                  key={tr.name}
                  type="button"
                  aria-pressed={selected}
                  className={selected ? 'chip chip--active' : 'chip'}
                  onClick={() => {
                    setCustomTracks((prev) =>
                      prev.includes(tr.name)
                        ? prev.length > 1
                          ? prev.filter((x) => x !== tr.name)
                          : prev
                        : [...prev, tr.name],
                    );
                  }}
                >
                  <span>{tr.name}</span>
                  <span className="chip__count num">{tr.count}</span>
                </button>
              );
            })}
          </div>

          <div className="custom-gen-card__controls">
            <div className="btn-group">
              <button
                type="button"
                className={customOnlyMcq ? 'chip chip--active' : 'chip'}
                aria-pressed={customOnlyMcq}
                onClick={() => setCustomOnlyMcq((v) => !v)}
              >
                仅抽选择题
              </button>
              <button
                type="button"
                className={customShuffle ? 'chip chip--active' : 'chip'}
                aria-pressed={customShuffle}
                onClick={() => setCustomShuffle((v) => !v)}
              >
                随机打乱题序
              </button>
              {[10, 20, 30, 50, 0].map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  className={customCount === cnt ? 'chip chip--active num' : 'chip num'}
                  onClick={() => setCustomCount(cnt)}
                >
                  {cnt === 0 ? '全部' : `${cnt} 题`}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() => handleGenerateCustomQuiz(true)}
            >
              <Shuffle size={14} aria-hidden="true" />
              <span>生成新一轮冲刺卷</span>
            </button>
          </div>
        </section>
      )}

      {/* 5. Permanent Type & Difficulty Filter + Option Shuffle Bar */}
      {tab !== 'search' && (
        <section className="type-filter-bar" aria-label="题型筛选与选项乱序控制">
          <div className="type-filter-bar__groups">
            <button
              type="button"
              className={typeFilter === 'ALL' ? 'chip chip--active' : 'chip'}
              onClick={() => {
                setTypeFilter('ALL');
                setCurIndex(0);
              }}
            >
              <span>全部题型</span>
              <span className="chip__count num">{rawDeck.questions.length}</span>
            </button>
            {ALL_QUESTION_TYPES.map((tp) => {
              const cnt = deckTypeCounts[tp] || 0;
              if (cnt === 0 && typeFilter !== tp) return null;
              return (
                <button
                  key={tp}
                  type="button"
                  className={typeFilter === tp ? 'chip chip--active' : 'chip'}
                  onClick={() => {
                    setTypeFilter(tp);
                    setCurIndex(0);
                  }}
                >
                  <span>{tp}</span>
                  <span className="chip__count num">{cnt}</span>
                </button>
              );
            })}

            <select
              aria-label="按难度筛选"
              className="select-input"
              value={diffFilter}
              onChange={(e) => {
                setDiffFilter(e.target.value as 'ALL' | '基础' | '进阶' | '困难');
                setCurIndex(0);
              }}
            >
              <option value="ALL">全部难度</option>
              <option value="基础">难度：基础</option>
              <option value="进阶">难度：进阶</option>
              <option value="困难">难度：困难</option>
            </select>
          </div>

          <div className="type-filter-bar__right">
            <button
              type="button"
              className={shuffleOpts ? 'chip chip--active' : 'chip'}
              aria-pressed={shuffleOpts}
              onClick={handleToggleShuffle}
            >
              <Shuffle size={13} aria-hidden="true" />
              <span>{shuffleOpts ? '选项自动乱序：开' : '选项自动乱序：关'}</span>
            </button>
          </div>
        </section>
      )}

      {/* 6. Exam Countdown Timer Bar */}
      {tab !== 'search' && mode === 'exam' && (
        <section className="exam-timer-bar" aria-label="整卷模考计时器">
          <div className="exam-timer-bar__left">
            <Timer size={15} aria-hidden="true" />
            <strong>整卷限时模考</strong>
            <span
              className={
                timerRemainingSec <= 300
                  ? 'exam-timer-readout exam-timer-readout--warn num'
                  : 'exam-timer-readout num'
              }
            >
              {formatCountdown(timerRemainingSec)}
            </span>
          </div>

          <div className="btn-group">
            <select
              aria-label="选择模考时长"
              className="select-input"
              value={timerDurationMin}
              onChange={(e) => {
                const m = Number(e.target.value);
                setTimerDurationMin(m);
                setTimerRemainingSec(m * 60);
                setTimerRunning(false);
              }}
            >
              <option value={30}>30 分钟</option>
              <option value={60}>60 分钟</option>
              <option value={90}>90 分钟</option>
              <option value={120}>120 分钟</option>
            </select>

            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => setTimerRunning((v) => !v)}
            >
              {timerRunning ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
              <span>{timerRunning ? '暂停计时' : '开始计时'}</span>
            </button>

            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => {
                setTimerRunning(false);
                setTimerRemainingSec(timerDurationMin * 60);
              }}
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>重置计时</span>
            </button>

            <button type="button" className="btn btn--primary btn--sm" onClick={handleSubmitCurrentDeck}>
              <Send size={14} aria-hidden="true" />
              <span>立即交卷</span>
            </button>
          </div>
        </section>
      )}

      {/* 7. Submission Result Banner */}
      {tab !== 'search' && lastSubmission && (
        <section className="role-card submission-banner" role="status" aria-label="交卷成绩单">
          <div className="submission-banner__top">
            <div className="submission-banner__title">
              <Award size={18} aria-hidden="true" />
              <strong>{lastSubmission.paperTitle} 交卷结算</strong>
              <span
                className={
                  lastSubmission.accuracyPct >= 80
                    ? 'badge badge--success num'
                    : lastSubmission.accuracyPct >= 60
                      ? 'badge badge--warning num'
                      : 'badge badge--error num'
                }
              >
                综合正确率 {lastSubmission.accuracyPct}%
              </span>
              <span className="badge num">
                选择 {lastSubmission.objectiveCorrect}/{lastSubmission.objectiveTotal}
              </span>
              {lastSubmission.openRated > 0 && (
                <span className="badge num">
                  解答掌握 {lastSubmission.openMastered}/{lastSubmission.openRated}
                </span>
              )}
              {lastElapsedSec !== null && (
                <span className="badge num">用时 {formatCountdown(lastElapsedSec)}</span>
              )}
            </div>

            <div className="btn-group">
              {lastSubmission.wrongQuestionIds.length > 0 && (
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() =>
                    handleDrillWrongIds(
                      lastSubmission.wrongQuestionIds,
                      `只刷错题 ${lastSubmission.paperCode} 共 ${lastSubmission.wrongQuestionIds.length} 题`,
                    )
                  }
                >
                  只刷本轮错题 {lastSubmission.wrongQuestionIds.length} 题
                </button>
              )}
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={handleResetCurrentDeck}
              >
                重新刷本轮
              </button>
              <button
                type="button"
                className="icon-btn icon-btn--sm"
                aria-label="关闭交卷结果横幅"
                onClick={() => setLastSubmission(null)}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 8. Two-Column DS Focused Quiz Workbench (Left 2/3 Single Question + Right 1/3 Sticky Answer Sheet) */}
      {tab !== 'search' && (
        <>
          {visibleQuestions.length === 0 ? (
            <section className="empty-state-box">
              <CheckCircle2 size={26} aria-hidden="true" />
              <h3 className="empty-state-box__title">
                {typeFilter !== 'ALL' || diffFilter !== 'ALL'
                  ? '当前筛选条件下暂无匹配题目'
                  : tab === 'wrong'
                    ? '错题本当前为空'
                    : tab === 'bookmarks'
                      ? '收藏夹暂无题目'
                      : tab === 'srs'
                        ? '今日待复习队列已全部完成'
                        : '当前队列暂无题目'}
              </h3>
              <p className="empty-state-box__desc">
                {typeFilter !== 'ALL' || diffFilter !== 'ALL'
                  ? '可以重置题型和难度筛选，查看该套卷或队列中的全部题目。'
                  : '切回按套卷刷题或自由组卷继续练习，答错与标记不会的题目会自动汇入错题本与间隔复习队列。'}
              </p>
              <div className="btn-group">
                {(typeFilter !== 'ALL' || diffFilter !== 'ALL') && (
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    onClick={() => {
                      setTypeFilter('ALL');
                      setDiffFilter('ALL');
                      setCurIndex(0);
                    }}
                  >
                    显示全部题型与难度
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => {
                    setTab('papers');
                    setTypeFilter('ALL');
                    setDiffFilter('ALL');
                    setCurIndex(0);
                  }}
                >
                  返回套卷刷题
                </button>
              </div>
            </section>
          ) : (
            <div className="quiz-layout">
              {currentQ && (() => {
                const obj = isMcq(currentQ);
                const picked = practice.selectedOptions[currentQ.id] || [];
                const submitted = Boolean(practice.submittedKeys[currentQ.id]);
                const gradeNow = getGradeResult(currentQ, practice);
                const isStarred = Boolean(practice.bookmarkedKeys[currentQ.id]);
                const selfRating = practice.selfRatings[currentQ.id];
                const draftVal = practice.selfDrafts[currentQ.id] || '';
                const noteVal = practice.selfNotes[currentQ.id] || '';
                const answerVisible = obj
                  ? submitted || Boolean(revealedKeys[currentQ.id])
                  : Boolean(revealedKeys[currentQ.id]) || Boolean(selfRating);
                const showEvidence = evidenceMode === 'always' || answerVisible;
                const hist = practice.attemptHistory[currentQ.id] || [];
                const histOpen = historyExpandedId === currentQ.id;

                const selDisplayLabels = currentOptionView
                  ? picked.map((k) => currentOptionView.origToDisplay[k] ?? k).sort()
                  : picked;
                const ansDisplayLabels = currentOptionView
                  ? currentQ.answerKeys.map((k) => currentOptionView.origToDisplay[k] ?? k).sort()
                  : currentQ.answerKeys;

                const subjHasDraft = draftVal.trim().length > 0;
                const subjDone =
                  !obj &&
                  (Boolean(selfRating) ||
                    Boolean(practice.doneKeys[currentQ.id]) ||
                    subjHasDraft ||
                    Boolean(revealedKeys[currentQ.id]));

                const nextPaper =
                  tab === 'papers' && activePaperIndex >= 0 && activePaperIndex < dataset.papers.length - 1
                    ? dataset.papers[activePaperIndex + 1]
                    : null;

                return (
                  <section className="quiz-main" aria-label="当前作答题目">
                    <div ref={questionCaptureRef} className="quiz-capture-scope">
                    {/* Question Header Bar */}
                    <header className="quiz-card-head">
                      <div className="badge-row">
                        {returnToSearchActive && (
                          <button
                            type="button"
                            className="btn btn--secondary btn--xs"
                            data-capture-ignore="true"
                            onClick={() => {
                              setReturnToSearchActive(false);
                              setTab('search');
                            }}
                          >
                            <ArrowLeft size={13} aria-hidden="true" />
                            <span>返回全库检索</span>
                          </button>
                        )}
                        <span className="badge badge--ink num">{currentQ.id}</span>
                        <span className="badge badge--accent">{currentQ.type}</span>
                        <span className="badge">{currentQ.sectionTag}</span>
                        <span className="badge">{currentQ.proofNode}</span>
                        <span
                          className={
                            currentQ.difficulty === '困难'
                              ? 'badge badge--error'
                              : currentQ.difficulty === '进阶'
                                ? 'badge badge--warning'
                                : 'badge'
                          }
                        >
                          {currentQ.difficulty}
                        </span>
                        {practice.srsNextDue[currentQ.id] && (
                          <span className="badge badge--warning num" data-capture-ignore="true">
                            <Clock size={11} aria-hidden="true" />
                            <span>SRS 排期</span>
                          </span>
                        )}
                      </div>

                      <div className="btn-group" data-capture-ignore="true">
                        <button
                          type="button"
                          className={
                            copiedShotId === currentQ.id
                              ? 'btn btn--secondary btn--sm btn--copied'
                              : 'btn btn--secondary btn--sm'
                          }
                          disabled={capturingId !== null}
                          title="把原题、选项与我的作答截图复制到剪贴板，不含标准解析与判分"
                          onClick={() => handleCaptureCurrentQuestion(currentQ)}
                        >
                          {copiedShotId === currentQ.id ? (
                            <Check size={14} aria-hidden="true" />
                          ) : (
                            <Camera size={14} aria-hidden="true" />
                          )}
                          <span>
                            {capturingId === currentQ.id
                              ? '截图中…'
                              : copiedShotId === currentQ.id
                                ? '已复制截图'
                                : '截图复制'}
                          </span>
                        </button>

                        <button
                          type="button"
                          className={isStarred ? 'icon-btn icon-btn--active' : 'icon-btn'}
                          aria-pressed={isStarred}
                          aria-label={isStarred ? '取消收藏本题' : '收藏本题'}
                          title={isStarred ? '已收藏，点击取消' : '收藏本题'}
                          onClick={() =>
                            onChangePractice((prev) => ({
                              ...prev,
                              bookmarkedKeys: {
                                ...prev.bookmarkedKeys,
                                [currentQ.id]: !prev.bookmarkedKeys[currentQ.id],
                              },
                            }))
                          }
                        >
                          <Star size={16} fill={isStarred ? 'currentColor' : 'none'} aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          className="icon-btn"
                          aria-label="重置本题作答"
                          title="重置本题作答状态"
                          onClick={() => handleResetSingleQuestion(currentQ)}
                        >
                          <RotateCcw size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </header>

                    {/* Stem Card */}
                    <div className="role-card role-card--question">
                      <div className="role-card__meta">
                        <div className="badge-row">
                          <span className="badge badge--ink num">
                            原题 | 第 {safeIndex + 1} / {visibleQuestions.length} 题
                          </span>
                          {obj && (
                            <span className="badge" data-capture-ignore="true">
                              <Shuffle size={11} aria-hidden="true" />
                              <span>{shuffleOpts ? '选项已乱序' : '原卷选项顺序'}</span>
                            </span>
                          )}
                        </div>
                        <span className="kbd-tip" data-capture-ignore="true">
                          快捷键 A/B/C/D 或 1/2/3/4 作答 | 左右方向键切题
                        </span>
                      </div>

                      <h3 className="quiz-q-title">
                        <RichMathMarkdown content={currentQ.title} inline />
                      </h3>

                      <div className="q-card__stem">
                        <RichMathMarkdown content={currentQ.stemMarkdown} />
                      </div>
                    </div>

                    {/* Objective MCQ Options */}
                    {obj && currentOptionView && (
                      <div className="option-list" role="group" aria-label="题目选项">
                        {currentOptionView.entries.map(({ item: opt, originalKey, displayKey }) => {
                          const isPicked = picked.includes(originalKey);
                          const isKey = currentQ.answerKeys.includes(originalKey);
                          const showGraded = submitted || Boolean(revealedKeys[currentQ.id]);

                          let cls = 'option-card';
                          if (submitted) cls += ' option-card--locked';
                          if (showGraded && isKey) cls += ' option-card--correct';
                          else if (showGraded && isPicked && !isKey) cls += ' option-card--wrong';
                          else if (isPicked) cls += ' option-card--selected';

                          return (
                            <button
                              key={`${currentQ.id}-${originalKey}-${displayKey}`}
                              type="button"
                              className={cls}
                              disabled={submitted}
                              aria-pressed={isPicked}
                              onClick={() => handleSelectOption(currentQ, originalKey)}
                            >
                              <span className="option-card__bubble">{displayKey}</span>
                              <span className="option-card__text">
                                <RichMathMarkdown content={opt.text} inline />
                              </span>
                              {showGraded && isKey && (
                                <span
                                  className="option-card__status option-card__status--ok"
                                  data-capture-ignore="true"
                                >
                                  <CheckCircle2 size={18} aria-hidden="true" />
                                  <span className="visually-hidden">正确答案</span>
                                </span>
                              )}
                              {showGraded && isPicked && !isKey && (
                                <span
                                  className="option-card__status option-card__status--err"
                                  data-capture-ignore="true"
                                >
                                  <XCircle size={18} aria-hidden="true" />
                                  <span className="visually-hidden">错误选项</span>
                                </span>
                              )}
                            </button>
                          );
                        })}

                        {submitted && (
                          <div className="option-lock-bar" role="status" data-capture-ignore="true">
                            <span
                              className={
                                gradeNow === 'correct'
                                  ? 'badge badge--success'
                                  : gradeNow === 'wrong'
                                    ? 'badge badge--error'
                                    : 'badge'
                              }
                            >
                              {gradeNow === 'correct'
                                ? `本题答对锁定 | 已选 ${selDisplayLabels.join('')}`
                                : `本题答错锁定 | 已选 ${selDisplayLabels.join('')} | 正确 ${ansDisplayLabels.join('')}`}
                            </span>
                            <button
                              type="button"
                              className="btn btn--ghost btn--xs"
                              onClick={() => handleResetSingleQuestion(currentQ)}
                            >
                              <RotateCcw size={13} aria-hidden="true" />
                              <span>重做本题</span>
                            </button>
                          </div>
                        )}

                        {!submitted && (
                          <div className="btn-group" data-capture-ignore="true">
                            {currentQ.type === '多选题' && mode === 'instant' && (
                              <button
                                type="button"
                                className="btn btn--primary btn--sm"
                                disabled={picked.length === 0}
                                onClick={() => handleSubmitSingleMcq(currentQ)}
                              >
                                提交多选答案 {selDisplayLabels.length > 0 ? `已选 ${selDisplayLabels.join('')}` : ''}
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn--secondary btn--sm"
                              onClick={() =>
                                setRevealedKeys((prev) => ({
                                  ...prev,
                                  [currentQ.id]: !prev[currentQ.id],
                                }))
                              }
                            >
                              <Eye size={14} aria-hidden="true" />
                              <span>{revealedKeys[currentQ.id] ? '收起解析' : '查看解析'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Subjective Proof / Open Experiment Draft Area */}
                    {!obj && (
                      <div className="practice-draft-wrap">
                        <div className="practice-draft-head" data-capture-ignore="true">
                          <span className="section-hint">
                            主观推导作答区，输入草稿即在右侧答题卡标注「✎ 已作答」
                          </span>
                          {selfRating === 'mastered' ? (
                            <span className="badge badge--success">✓ 已掌握 | 答题卡已标绿</span>
                          ) : selfRating === 'fuzzy' ? (
                            <span className="badge badge--warning">~ 有点模糊 | 答题卡已标黄</span>
                          ) : selfRating === 'missed' ? (
                            <span className="badge badge--error">✕ 不会 | 已入错题本</span>
                          ) : subjDone ? (
                            <span className="badge badge--accent">✎ 已作答 | 待点下方自评</span>
                          ) : null}
                        </div>

                        <div className="capture-draft-label capture-only-hidden" data-capture-only="true">
                          我的作答
                        </div>

                        <textarea
                          className="practice-textarea"
                          rows={4}
                          placeholder="写下你的引理推导步骤、关键不等式放缩或补测实验设计，再对照下方标准解析自评掌握度…"
                          value={draftVal}
                          onChange={(e) => {
                            const val = e.target.value;
                            onChangePractice((prev) => ({
                              ...prev,
                              selfDrafts: { ...prev.selfDrafts, [currentQ.id]: val },
                              doneKeys:
                                val.trim().length > 0
                                  ? { ...prev.doneKeys, [currentQ.id]: true }
                                  : prev.doneKeys,
                            }));
                          }}
                        />

                        <div className="practice-draft-actions" data-capture-ignore="true">
                          <button
                            type="button"
                            className="btn btn--primary btn--sm"
                            onClick={() => {
                              const willOpen = !revealedKeys[currentQ.id];
                              setRevealedKeys((prev) => ({ ...prev, [currentQ.id]: willOpen }));
                              if (willOpen) {
                                onChangePractice((prev) => ({
                                  ...prev,
                                  doneKeys: { ...prev.doneKeys, [currentQ.id]: true },
                                }));
                              }
                            }}
                          >
                            <Eye size={14} aria-hidden="true" />
                            <span>{answerVisible ? '隐藏标准答案与解析' : '查看标准答案与解析'}</span>
                          </button>

                          <div className="btn-group" role="group" aria-label="主观题掌握度自评">
                            {(['mastered', 'fuzzy', 'missed'] as SelfRating[]).map((r) => (
                              <button
                                key={r}
                                type="button"
                                className={selfRating === r ? 'chip chip--active' : 'chip'}
                                aria-pressed={selfRating === r}
                                onClick={() => handleRateOpen(currentQ, r)}
                              >
                                {RATING_LABELS[r]}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Capture-only neutral footer strip (hidden on live page, revealed in exported PNG) */}
                    <div className="capture-only-footer capture-only-hidden" data-capture-only="true">
                      <span className="capture-only-footer__brand">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <rect x="2.5" y="2.5" width="5.5" height="5.5" stroke="currentColor" strokeWidth="1.8" />
                          <rect x="16" y="2.5" width="5.5" height="5.5" stroke="currentColor" strokeWidth="1.8" />
                          <rect x="2.5" y="16" width="5.5" height="5.5" stroke="currentColor" strokeWidth="1.8" />
                          <rect x="16" y="16" width="5.5" height="5.5" stroke="currentColor" strokeWidth="1.8" />
                          <path d="M8 8L16 16M16 8L8 16" stroke="currentColor" strokeWidth="1.8" />
                          <polygon points="12,7.5 16.5,12 12,16.5 7.5,12" fill="currentColor" />
                        </svg>
                        <span>非光滑无人机 | {currentQ.id}</span>
                      </span>
                      <span className="capture-only-footer__attempt num">
                        {obj
                          ? selDisplayLabels.length > 0
                            ? `我的作答：已选 ${selDisplayLabels.join('、')}`
                            : '我的作答：尚未作答'
                          : subjHasDraft
                            ? '我的作答：已填写推导草稿'
                            : '我的作答：尚未填写'}
                      </span>
                    </div>
                    </div>

                    {/* Standard Answer & Full Proof Card */}
                    {answerVisible && (
                      <div className="role-card role-card--answer">
                        <div className="role-card__meta">
                          <span className="badge badge--success">标准答案与逐步推导解析</span>
                          <button
                            type="button"
                            className="btn btn--ghost btn--xs"
                            onClick={() =>
                              setOpenNotes((prev) => ({
                                ...prev,
                                [currentQ.id]: !prev[currentQ.id],
                              }))
                            }
                          >
                            <span>{openNotes[currentQ.id] ? '收起个人笔记' : noteVal ? '编辑个人笔记' : '添加个人笔记'}</span>
                          </button>
                        </div>

                        {obj && shuffleOpts && (
                          <div className="answer-shuffle-note num">
                            本轮乱序正确选项：{ansDisplayLabels.join('')} | 原卷选项：{currentQ.answerKeys.join('')}
                          </div>
                        )}

                        <RichMathMarkdown content={currentQ.answerMarkdown} />

                        {openNotes[currentQ.id] && (
                          <textarea
                            className="practice-textarea"
                            rows={2}
                            placeholder="记录易错点、公式提醒或后续补测待办…"
                            value={noteVal}
                            onChange={(e) => {
                              const val = e.target.value;
                              onChangePractice((prev) => ({
                                ...prev,
                                selfNotes: { ...prev.selfNotes, [currentQ.id]: val },
                              }));
                            }}
                          />
                        )}
                      </div>
                    )}

                    {/* Inline PyMuPDF Yellow-Highlighted Provenance Evidence Clips */}
                    {showEvidence && currentQ.provenance.length > 0 && (
                      <QuestionEvidenceBlock
                        questionId={currentQ.id}
                        provenance={currentQ.provenance}
                        onOpenProvenance={openProvenance}
                      />
                    )}

                    {/* Collapsible Anti-Spoiler Attempt History */}
                    {hist.length > 0 && (
                      <div className="history-box">
                        <button
                          type="button"
                          className="history-spoiler-btn"
                          aria-expanded={histOpen}
                          onClick={() => setHistoryExpandedId(histOpen ? null : currentQ.id)}
                        >
                          <span className="history-spoiler-btn__left num">
                            <History size={13} aria-hidden="true" />
                            <span>
                              历史作答 {hist.length} 次 | {histOpen ? '点击收起' : '默认折叠防剧透'}
                            </span>
                          </span>
                          {histOpen ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
                        </button>
                        {histOpen && (
                          <ul className="attempt-list">
                            {hist.slice(0, 6).map((h, i) => (
                              <li key={i} className="attempt-list__row">
                                <span className="attempt-list__time num">{formatTime(h.ts)}</span>
                                <span className="badge">{h.mode === 'exam' ? '整卷交卷' : '即时判题'}</span>
                                {h.selected && (
                                  <span
                                    className={
                                      h.isCorrect ? 'badge badge--success num' : 'badge badge--error num'
                                    }
                                  >
                                    原卷选 {h.selected.join('')} | {h.isCorrect ? '✓' : '✕'}
                                  </span>
                                )}
                                {h.selfRating && <span className="badge">{RATING_LABELS[h.selfRating]}</span>}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}

                    {/* Desktop Prev / Next Navigation Footer */}
                    <footer className="quiz-nav-footer">
                      <button
                        type="button"
                        className="btn btn--secondary"
                        disabled={safeIndex <= 0}
                        onClick={goPrevQuestion}
                      >
                        <ArrowLeft size={15} aria-hidden="true" />
                        <span>上一题</span>
                      </button>

                      <span className="pager-count num">
                        {safeIndex + 1} / {visibleQuestions.length}
                      </span>

                      <div className="btn-group">
                        {safeIndex >= visibleQuestions.length - 1 && nextPaper && (
                          <button
                            type="button"
                            className="btn btn--secondary"
                            onClick={() => {
                              setActivePaperId(nextPaper.id);
                              setTypeFilter('ALL');
                              setDiffFilter('ALL');
                              setCurIndex(0);
                              setLastSubmission(null);
                              showToast(`已切换到下一套 ${nextPaper.code}`);
                            }}
                          >
                            <span>下一套 {nextPaper.code}</span>
                            <ArrowRight size={15} aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn--primary"
                          disabled={safeIndex >= visibleQuestions.length - 1}
                          onClick={goNextQuestion}
                        >
                          <span>下一题</span>
                          <ArrowRight size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </footer>
                  </section>
                );
              })()}

              {/* Right Sticky Answer Sheet Rail (Desktop >= 1025px) */}
              <aside className="quiz-rail desktop-only-rail" aria-label="当前队列答题卡">
                {renderAnswerSheet()}
              </aside>

              {/* Mobile Sticky Bottom Quiz Bar (<= 1024px) */}
              <div className="mobile-quiz-bar">
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  disabled={safeIndex <= 0}
                  onClick={goPrevQuestion}
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>上一题</span>
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => setMobileSheetOpen(true)}
                >
                  <Grid2x2 size={15} aria-hidden="true" />
                  <span className="num">
                    {safeIndex + 1} / {visibleQuestions.length} 答题卡
                  </span>
                </button>
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  disabled={safeIndex >= visibleQuestions.length - 1}
                  onClick={goNextQuestion}
                >
                  <span>下一题</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* 9. Full-Bank Search & Browse Mode */}
      {tab === 'search' && (
        <>
          <section className="optics-paper-panel" aria-label="全库关键词检索与多维筛选">
            <input
              type="search"
              className="search-input"
              placeholder="输入题号、引理定理名、公式符号或英文原文检索全部 227 题，例如：双峰、外部正性、LCCBF、RTD、Boyd、Crazyflie…"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
            <div className="type-filter-bar__groups">
              <button
                type="button"
                className={sectionFilter === 'ALL' ? 'chip chip--active' : 'chip'}
                onClick={() => setSectionFilter('ALL')}
              >
                全部专题
              </button>
              {ALL_SECTION_TAGS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  className={sectionFilter === sec ? 'chip chip--active' : 'chip'}
                  onClick={() => setSectionFilter(sec)}
                >
                  {sec}
                </button>
              ))}
            </div>
            <div className="type-filter-bar__groups">
              <button
                type="button"
                className={typeFilter === 'ALL' ? 'chip chip--active' : 'chip'}
                onClick={() => setTypeFilter('ALL')}
              >
                全部题型
              </button>
              {ALL_QUESTION_TYPES.map((tp) => (
                <button
                  key={tp}
                  type="button"
                  className={typeFilter === tp ? 'chip chip--active' : 'chip'}
                  onClick={() => setTypeFilter(tp)}
                >
                  {tp}
                </button>
              ))}
              <span className="section-hint num">命中 {visibleQuestions.length} 题</span>
            </div>
          </section>

          <div className="browse-list">
            {visibleQuestions.slice(0, 80).map((q) => {
              const paper = paperById.get(q.paperId);
              return (
                <article key={q.id} className="browse-card">
                  <div className="browse-card__head">
                    <div className="badge-row">
                      <span className="badge badge--ink num">{q.id}</span>
                      <span className="badge badge--accent">{q.type}</span>
                      <span className="badge">{q.sectionTag}</span>
                      <span className="badge">{q.proofNode}</span>
                      {paper && <span className="section-hint">{paper.titleZh}</span>}
                    </div>
                    <div className="btn-group">
                      <button
                        type="button"
                        className={
                          copiedShotId === q.id
                            ? 'btn btn--secondary btn--xs btn--copied'
                            : 'btn btn--secondary btn--xs'
                        }
                        disabled={capturingId !== null}
                        title="把原题、选项与我的作答截图复制到剪贴板，不含解析"
                        onClick={() => handleCaptureSearchQuestion(q)}
                      >
                        {copiedShotId === q.id ? (
                          <Check size={12} aria-hidden="true" />
                        ) : (
                          <Camera size={12} aria-hidden="true" />
                        )}
                        <span>
                          {capturingId === q.id
                            ? '截图中…'
                            : copiedShotId === q.id
                              ? '已复制'
                              : '截图复制'}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="btn btn--primary btn--xs"
                        onClick={() => handleJumpFromSearch(q)}
                      >
                        <BookOpen size={13} aria-hidden="true" />
                        <span>去刷这题</span>
                      </button>
                    </div>
                  </div>
                  <h4 className="browse-card__title">
                    <RichMathMarkdown content={q.title} inline />
                  </h4>
                  <div className="browse-card__stem">
                    <RichMathMarkdown content={q.stemMarkdown} />
                  </div>
                  <div className="browse-card__foot">
                    <span className="section-hint num">
                      原文高亮溯源 {q.provenance.length} 处 | 难度 {q.difficulty}
                    </span>
                    {q.provenance[0] && (
                      <button
                        type="button"
                        className="btn btn--secondary btn--xs"
                        onClick={() => openProvenance(q.provenance[0], 'clip')}
                      >
                        查看首处原文截图 p.{q.provenance[0].page}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {/* Mobile Answer-Sheet Bottom Modal */}
      {mobileSheetOpen && (
        <div
          className="mobile-sheet-scrim"
          role="dialog"
          aria-modal="true"
          aria-label="移动端答题卡"
          onClick={() => setMobileSheetOpen(false)}
        >
          <div className="mobile-sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div className="mobile-sheet-panel__head">
              <strong>答题卡 {visibleQuestions.length} 题</strong>
              <button
                type="button"
                className="icon-btn icon-btn--sm"
                aria-label="关闭答题卡"
                onClick={() => setMobileSheetOpen(false)}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
            {renderAnswerSheet(() => setMobileSheetOpen(false))}
          </div>
        </div>
      )}

      {/* Hidden Off-Screen Staging Card for Full-Bank Search Screenshot Capture */}
      {searchCaptureQ && (() => {
        const q = searchCaptureQ;
        const obj = isMcq(q);
        const picked = practice.selectedOptions[q.id] || [];
        const draftVal = practice.selfDrafts[q.id] || '';
        const optView = obj ? buildOptionView(q, false, q.id) : null;
        const pickedLabels = optView
          ? picked.map((k) => optView.origToDisplay[k] ?? k).sort()
          : picked;
        const hasDraft = draftVal.trim().length > 0;
        return (
          <div className="search-capture-staging" aria-hidden="true">
            <div ref={searchCaptureRef} className="quiz-capture-scope">
              <header className="quiz-card-head">
                <div className="badge-row">
                  <span className="badge badge--ink num">{q.id}</span>
                  <span className="badge badge--accent">{q.type}</span>
                  <span className="badge">{q.sectionTag}</span>
                  <span className="badge">{q.proofNode}</span>
                  <span className="badge">{q.difficulty}</span>
                </div>
              </header>
              <div className="role-card role-card--question">
                <h3 className="quiz-q-title">
                  <RichMathMarkdown content={q.title} inline />
                </h3>
                <div className="q-card__stem">
                  <RichMathMarkdown content={q.stemMarkdown} />
                </div>
              </div>
              {obj && optView && (
                <div className="option-list">
                  {optView.entries.map(({ item: opt, originalKey, displayKey }) => {
                    const isPicked = picked.includes(originalKey);
                    return (
                      <div
                        key={`sc-${q.id}-${originalKey}`}
                        className={isPicked ? 'option-card option-card--selected' : 'option-card'}
                        aria-pressed={isPicked}
                      >
                        <span className="option-card__bubble">{displayKey}</span>
                        <span className="option-card__text">
                          <RichMathMarkdown content={opt.text} inline />
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
              {!obj && (
                <div className="practice-draft-wrap">
                  <div className="capture-draft-label">我的作答</div>
                  <textarea className="practice-textarea" rows={4} readOnly value={draftVal} />
                </div>
              )}
              <div className="capture-only-footer capture-only-hidden" data-capture-only="true">
                <span className="capture-only-footer__brand">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <rect x="2.5" y="2.5" width="5.5" height="5.5" stroke="currentColor" strokeWidth="1.8" />
                    <rect x="16" y="2.5" width="5.5" height="5.5" stroke="currentColor" strokeWidth="1.8" />
                    <rect x="2.5" y="16" width="5.5" height="5.5" stroke="currentColor" strokeWidth="1.8" />
                    <rect x="16" y="16" width="5.5" height="5.5" stroke="currentColor" strokeWidth="1.8" />
                    <path d="M8 8L16 16M16 8L8 16" stroke="currentColor" strokeWidth="1.8" />
                    <polygon points="12,7.5 16.5,12 12,16.5 7.5,12" fill="currentColor" />
                  </svg>
                  <span>非光滑无人机 | {q.id}</span>
                </span>
                <span className="capture-only-footer__attempt num">
                  {obj
                    ? pickedLabels.length > 0
                      ? `我的作答：已选 ${pickedLabels.join('、')}`
                      : '我的作答：尚未作答'
                    : hasDraft
                      ? '我的作答：已填写推导草稿'
                      : '我的作答：尚未填写'}
                </span>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Toast Feedback */}
      {toastMsg && (
        <div className="toast-notice" role="status" aria-live="polite">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
