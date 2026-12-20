import { useMemo, useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  ExternalLink,
  Library,
  Search,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { PDF_CATALOG, type PdfCatalogDoc } from '../data/pdfCatalog.generated';
import { downloadDecryptedPdf } from '../utils/cryptoVault';
import { EncryptedPdfCanvas } from './EncryptedPdfCanvas';

interface GdutHoldingItem {
  book: string;
  author: string;
  roleInProof: string;
  opacPrint: string;
  ebookAccess: string;
  ebookUrl?: string;
  inAppDocId?: string;
}

const GDUT_CLASSIC_HOLDINGS: GdutHoldingItem[] = [
  {
    book: 'Convex Optimization / 凸优化',
    author: 'Stephen Boyd & Lieven Vandenberghe',
    roleInProof: '凸包、Minkowski 和、分离超平面、非凸圆盘挖洞投影一阶条件（引理 3、5、6 与定理 4）',
    opacPrint: '龙洞馆藏 3 册可借 | 索书号 O174.13/B92（清华大学出版社 2013）',
    ebookAccess: '广工校园网 Cambridge 电子教材（itextbook.cn）免登录全文在线读 + 站内内置 Stanford 官方免费 PDF',
    ebookUrl: 'https://www.itextbook.cn/',
    inAppDocId: 'T01',
  },
  {
    book: 'Convex Analysis / 凸分析',
    author: 'R. Tyrrell Rockafellar',
    roleInProof: '不相交紧凸集投影分离、支撑函数与开阴影凸性（引理 3、引理 6）',
    opacPrint: '馆藏影印本 O174.13/R682（1 册）与中译本 O174.13/1（3 册）均在架',
    ebookAccess: '广工校园网爱学术（iresearchbook.cn）已订购 Princeton 2015 原版在线读 + 站内内置 Bauschke-Combettes (R69)',
    ebookUrl: 'https://www.iresearchbook.cn/',
    inAppDocId: 'R69',
  },
  {
    book: 'Digital Control of Dynamic Systems / Computer-Controlled Systems',
    author: 'Franklin & Powell / Åström & Wittenmark',
    roleInProof: '零阶保持 ZOH 精确离散化、采样双积分器与两步无差拍反馈增益（引理 1、引理 2）',
    opacPrint: '大学城/龙洞馆藏 Franklin TP13/F831(3)、TP27/F335 与 Åström TP273/A859 均在架',
    ebookAccess: '广工校园网读秀/汇雅图像电子书免登录读 Franklin 中译本（436p）+ 站内内置 Åström-Murray (T02) 与数字控制讲义',
    ebookUrl: 'https://opac.gdut.edu.cn/',
    inAppDocId: 'T02',
  },
  {
    book: 'Nonlinear Systems / 非线性系统',
    author: 'Hassan K. Khalil',
    roleInProof: '连续时间微分方程解存在唯一性、比较引理、前向不变性与扰动输入状态稳定（定理 1、引理 2）',
    opacPrint: '大学城/揭阳馆藏 4 个版本共 10 册可借 | 索书号 TP271/33（英文）、TP271/36（中译第三版）',
    ebookAccess: '广工无电子全文订购，建议借阅纸本 + 站内内置 AMS 免费常微分方程与动力系统教材 Teschl (T03)',
    ebookUrl: 'https://opac.gdut.edu.cn/',
    inAppDocId: 'T03',
  },
  {
    book: 'Computational Geometry: Algorithms and Applications / 计算几何',
    author: 'Mark de Berg et al.',
    roleInProof: '凸多边形偏移、Minkowski 和、半平面求交与线段/圆弧有限临界点枚举（定理 3、定理 4、算法 1）',
    opacPrint: '馆藏邓俊辉译第 3 版 O18/B45（3 册）与第 2 版 O18/D35（10 册）均在架',
    ebookAccess: '广工 Springer 仅覆盖 2012/2016–2022，文泉学堂未授权；站内内置马里兰大学官方免费讲义 Mount CMSC 754 (T06)',
    ebookUrl: 'https://opac.gdut.edu.cn/',
    inAppDocId: 'T06',
  },
  {
    book: 'Set-Theoretic Methods in Control / Positive Linear Systems',
    author: 'Blanchini & Miani / Farina & Rinaldi',
    roleInProof: '鲁棒正不变集、外部正性与非负脉冲响应核 L1 峰值增益（引理 2）',
    opacPrint: '广工 OPAC 无纸本馆藏，Springer（2008/2015）与爱学术为试读',
    ebookAccess: '站内直接内置同源免费正版经典教材 Boyd & Barratt 1991 (R67) 与外部正性文献 Lunze / Schwab (R65, R66)',
    ebookUrl: 'https://library.gdut.edu.cn/',
    inAppDocId: 'R67',
  },
];

export function LibraryView() {
  const [activeTrack, setActiveTrack] = useState<string>('ALL');
  const [query, setQuery] = useState('');
  const [activeDoc, setActiveDoc] = useState<PdfCatalogDoc>(() => PDF_CATALOG[0]);
  const [pageNum, setPageNum] = useState(1);
  const [totalPages, setTotalPages] = useState(activeDoc ? activeDoc.pages : 1);
  const [pageInput, setPageInput] = useState('1');
  const [zoom, setZoom] = useState(1);
  const [nativeFallback, setNativeFallback] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [gdutOpen, setGdutOpen] = useState(true);

  const tracks = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of PDF_CATALOG) {
      map.set(d.subGroup, (map.get(d.subGroup) || 0) + 1);
    }
    return Array.from(map.entries());
  }, []);

  const groupedDocs = useMemo(() => {
    const kw = query.trim().toLowerCase();
    const list = PDF_CATALOG.filter((d) => {
      if (activeTrack !== 'ALL' && d.subGroup !== activeTrack) return false;
      if (!kw) return true;
      return (
        d.id.toLowerCase().includes(kw) ||
        d.code.toLowerCase().includes(kw) ||
        d.shortTitle.toLowerCase().includes(kw) ||
        d.title.toLowerCase().includes(kw) ||
        d.authorOrMeta.toLowerCase().includes(kw) ||
        d.subGroup.toLowerCase().includes(kw)
      );
    });
    const map = new Map<string, PdfCatalogDoc[]>();
    for (const d of list) {
      const arr = map.get(d.subGroup) || [];
      arr.push(d);
      map.set(d.subGroup, arr);
    }
    return Array.from(map.entries());
  }, [activeTrack, query]);

  const selectDoc = (doc: PdfCatalogDoc) => {
    setActiveDoc(doc);
    setPageNum(1);
    setPageInput('1');
    setTotalPages(doc.pages);
    setZoom(1);
    setNativeFallback(false);
  };

  const selectById = (docId: string) => {
    const found = PDF_CATALOG.find((d) => d.id === docId);
    if (found) selectDoc(found);
  };

  const goPage = (next: number) => {
    const clamped = Math.max(1, Math.min(totalPages, next));
    setPageNum(clamped);
    setPageInput(String(clamped));
  };

  const handleWheel: React.WheelEventHandler<HTMLDivElement> = (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setZoom((z) => {
      const next = e.deltaY < 0 ? z + 0.15 : z - 0.15;
      return Math.round(Math.max(0.6, Math.min(2.6, next)) * 100) / 100;
    });
  };

  const handleDownload = async () => {
    if (!activeDoc) return;
    setDownloading(true);
    try {
      await downloadDecryptedPdf(activeDoc.pdfUrl, `${activeDoc.id}.pdf`);
    } finally {
      setDownloading(false);
    }
  };

  if (!activeDoc) {
    return <div className="panel empty-state">暂无可加载的加密文献索引。</div>;
  }

  return (
    <div>
      <section className="panel gdut-card" aria-label="广东工业大学图书馆经典教材实查馆藏">
        <div className="gdut-card__head">
          <div>
            <h2 className="gdut-card__title">
              <Building2 size={15} style={{ verticalAlign: '-2px', marginRight: '6px' }} />
              广东工业大学图书馆经典教材馆藏与校园网合法电子书核查表
            </h2>
            <p className="gdut-card__sub">
              2026-12-20 经广工校园网实查 OPAC、Cambridge 电子教材、爱学术、SpringerLink 与读秀汇雅所得结果，均采用正版馆藏或高校官方开放 PDF。
            </p>
          </div>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={() => setGdutOpen((v) => !v)}
          >
            {gdutOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            <span>{gdutOpen ? '收起馆藏核查表' : '展开馆藏核查表'}</span>
          </button>
        </div>

        {gdutOpen && (
          <div className="gdut-table-wrap">
            <table className="gdut-table">
              <thead>
                <tr>
                  <th>经典教材</th>
                  <th>对应定理证明基础</th>
                  <th>广工纸本馆藏索书号</th>
                  <th>电子书与站内直读</th>
                </tr>
              </thead>
              <tbody>
                {GDUT_CLASSIC_HOLDINGS.map((item) => (
                  <tr key={item.book}>
                    <td>
                      <strong>{item.book}</strong>
                      <div style={{ color: 'var(--color-text-3)', marginTop: '2px' }}>{item.author}</div>
                    </td>
                    <td>{item.roleInProof}</td>
                    <td>{item.opacPrint}</td>
                    <td>
                      <div>{item.ebookAccess}</div>
                      <div style={{ display: 'flex', gap: '8px', marginTop: '4px', flexWrap: 'wrap' }}>
                        {item.inAppDocId && PDF_CATALOG.some((d) => d.id === item.inAppDocId) && (
                          <button
                            type="button"
                            className="btn btn--primary btn--xs"
                            onClick={() => selectById(item.inAppDocId!)}
                          >
                            站内打开 {item.inAppDocId}
                          </button>
                        )}
                        {item.ebookUrl && (
                          <a
                            className="gdut-link"
                            href={item.ebookUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            广工检索入口 <ExternalLink size={11} style={{ verticalAlign: '-1px' }} />
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="library-layout">
        <aside className="panel library-sidebar">
          <div className="library-sidebar__head">
            <Library size={16} />
            <strong>全套 {PDF_CATALOG.length} 份加密原件与开放教材库</strong>
          </div>

          <div className="lib-track-pills">
            <button
              type="button"
              className={activeTrack === 'ALL' ? 'filter-chip filter-chip--active' : 'filter-chip'}
              onClick={() => setActiveTrack('ALL')}
            >
              全部 {PDF_CATALOG.length}
            </button>
            {tracks.map(([name, cnt]) => (
              <button
                key={name}
                type="button"
                className={activeTrack === name ? 'filter-chip filter-chip--active' : 'filter-chip'}
                onClick={() => setActiveTrack(name)}
              >
                {name} {cnt}
              </button>
            ))}
          </div>

          <div className="lib-search-wrap">
            <Search size={14} />
            <input
              type="search"
              className="lib-search-input"
              placeholder="筛选编号、论文标题、教材或作者…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="lib-list">
            {groupedDocs.map(([subGroup, items]) => (
              <div key={subGroup} className="lib-group">
                <div className="lib-group__title">
                  <span>{subGroup}</span>
                  <span className="mono">{items.length}</span>
                </div>
                {items.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    className={doc.id === activeDoc.id ? 'lib-item lib-item--active' : 'lib-item'}
                    onClick={() => selectDoc(doc)}
                  >
                    <span className="lib-item__title">
                      <span className="mono">{doc.code}</span> {doc.shortTitle}
                    </span>
                    <span className="lib-item__meta mono">
                      {doc.pages}p / {doc.sizeMb} MB
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </aside>

        <section className="panel library-reader">
          <header className="reader-head">
            <div className="reader-head__info">
              <h2 className="reader-head__title">
                <span className="mono">{activeDoc.code}</span> {activeDoc.title}
              </h2>
              <p className="reader-head__sub">{activeDoc.authorOrMeta}</p>
            </div>

            <div className="drawer-toolbar__group">
              <button
                type="button"
                className="icon-btn icon-btn--sm"
                disabled={pageNum <= 1}
                onClick={() => goPage(pageNum - 1)}
                title="上一页"
              >
                <ChevronLeft size={15} />
              </button>
              <form
                className="page-jump-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = Number.parseInt(pageInput, 10);
                  if (Number.isFinite(parsed)) goPage(parsed);
                }}
              >
                <input
                  className="page-jump-input mono"
                  value={pageInput}
                  onChange={(e) => setPageInput(e.target.value)}
                  aria-label="跳转页码"
                />
                <span className="mono page-jump-total">/ {totalPages}</span>
              </form>
              <button
                type="button"
                className="icon-btn icon-btn--sm"
                disabled={pageNum >= totalPages}
                onClick={() => goPage(pageNum + 1)}
                title="下一页"
              >
                <ChevronRight size={15} />
              </button>

              <button
                type="button"
                className="icon-btn icon-btn--sm"
                onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.15) * 100) / 100))}
                title="缩小"
              >
                <ZoomOut size={15} />
              </button>
              <button type="button" className="btn btn--quiet btn--sm mono" onClick={() => setZoom(1)}>
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                className="icon-btn icon-btn--sm"
                onClick={() => setZoom((z) => Math.min(2.6, Math.round((z + 0.15) * 100) / 100))}
                title="放大"
              >
                <ZoomIn size={15} />
              </button>

              <button
                type="button"
                className="btn btn--secondary btn--sm"
                disabled={downloading}
                onClick={handleDownload}
              >
                <Download size={14} />
                <span>{downloading ? '解密中…' : '下载 PDF'}</span>
              </button>
            </div>
          </header>

          <div className="reader-body" onWheel={handleWheel}>
            <EncryptedPdfCanvas
              pdfUrl={activeDoc.pdfUrl}
              pageNum={pageNum}
              zoom={zoom}
              docTitle={activeDoc.shortTitle}
              nativeFallback={nativeFallback}
              onToggleNative={setNativeFallback}
              onLoadedPageCount={(n) => setTotalPages(n)}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
