export type QuestionType = '单选题' | '多选题' | '推导证明题' | '开放补测题';

export type SectionTag =
  | '动力学与滞后建模'
  | '误差管与估计延迟'
  | '制动几何与双峰阈值'
  | '非凸投影与多机分隔'
  | '仿真与六自由度鲁棒'
  | '开放问题与补测实验'
  | '经典文献精读';

export type ProvenanceRole =
  | '初稿主论文'
  | '中文完整报告'
  | '核心参考文献'
  | '经典教材讲义'
  | '硬件预研文档';

export type NormRect = [number, number, number, number];

export interface ProvenanceAnchor {
  docId: string;
  docTitle: string;
  docFullTitle: string;
  role: ProvenanceRole;
  page: number;
  totalPages: number;
  section: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  highlights: NormRect[];
  highlightPhrase: string;
  whyRelevant: string;
  quote: string;
  matchMethod?: string;
}

export interface QuestionOption {
  key: string;
  text: string;
}

export interface StudyQuestion {
  id: string;
  paperId: number;
  paperCode: string;
  num: number;
  type: QuestionType;
  sectionTag: SectionTag;
  proofNode: string;
  difficulty: '基础' | '进阶' | '困难';
  title: string;
  stemMarkdown: string;
  options: QuestionOption[];
  answerKeys: string[];
  answerMarkdown: string;
  provenance: ProvenanceAnchor[];
}

export interface PaperProofNode {
  label: string;
  page: number;
  summary: string;
}

export interface StudyPaper {
  id: number;
  code: string;
  docId: string;
  track: string;
  titleEn: string;
  titleZh: string;
  authors: string;
  venue: string;
  year: number;
  pages: number;
  sizeMb: number;
  subtitle: string;
  coreTakeaway: string;
  proofOutline: PaperProofNode[];
  questionCount: number;
  mcqCount: number;
  openCount: number;
  sectionCounts: Record<string, number>;
  questionIds: string[];
}

export interface ProofChainNode {
  paperCode: string;
  docId: string;
  label: string;
  page: number;
  summary: string;
  questionIds: string[];
}

export interface ProofChain {
  id: string;
  code: string;
  title: string;
  summary: string;
  nodes: ProofChainNode[];
}

export interface StudyDataset {
  summary: {
    sourceTitle: string;
    totalPapers: number;
    totalPages: number;
    totalQuestions: number;
    typeCounts: Record<string, number>;
    sectionCounts: Record<string, number>;
    totalProvenanceLinks: number;
    highlightedLinks: number;
    uniqueDocsCited: number;
    tracks: Array<{ name: string; count: number }>;
  };
  papers: StudyPaper[];
  proofChains: ProofChain[];
  questions: StudyQuestion[];
}

export type SelfRating = 'mastered' | 'fuzzy' | 'missed';

export interface AttemptRecord {
  ts: number;
  mode: 'instant' | 'exam';
  selected?: string[];
  isCorrect?: boolean;
  selfRating?: SelfRating;
}

export interface PaperSubmission {
  id: string;
  paperId: number;
  paperCode: string;
  paperTitle: string;
  ts: number;
  objectiveCorrect: number;
  objectiveTotal: number;
  openMastered: number;
  openRated: number;
  accuracyPct: number;
  wrongQuestionIds: string[];
}

export interface PracticeState {
  doneKeys: Record<string, boolean>;
  bookmarkedKeys: Record<string, boolean>;
  selectedOptions: Record<string, string[]>;
  submittedKeys: Record<string, boolean>;
  selfNotes: Record<string, string>;
  selfDrafts: Record<string, string>;
  selfRatings: Record<string, SelfRating>;
  srsNextDue: Record<string, number>;
  srsStreak: Record<string, number>;
  attemptHistory: Record<string, AttemptRecord[]>;
  paperSubmissions: PaperSubmission[];
}

export interface DrawerTarget {
  docId: string;
  page: number;
  x0?: number;
  y0?: number;
  x1?: number;
  y1?: number;
  highlights?: NormRect[];
  initialMode: 'clip' | 'full';
  role?: ProvenanceRole;
  section?: string;
  whyRelevant?: string;
  quote?: string;
  highlightPhrase?: string;
}

export type AppView = 'mockbank' | 'proofmap' | 'library';
