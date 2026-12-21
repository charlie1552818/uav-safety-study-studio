import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, Moon, ShieldCheck, Sun } from 'lucide-react';
import type { ThemeMode } from '../utils/storage';
import { unlockVault } from '../utils/cryptoVault';

interface PasswordGateProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onUnlocked: () => void;
}

export function PasswordGate({ theme, onToggleTheme, onUnlocked }: PasswordGateProps) {
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [remember, setRemember] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = password.trim();
    if (!trimmed) {
      setErrorMsg('请输入访问密码。');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    const res = await unlockVault(trimmed, remember);
    setSubmitting(false);
    if (res.ok) {
      setPassword('');
      onUnlocked();
    } else {
      setErrorMsg(res.error || '访问密码不正确，请核对后重试。');
      inputRef.current?.select();
    }
  };

  return (
    <div className="gate-shell">
      <div className="gate-topbar">
        <div className="brand-link">
          <span className="brand-stamp" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <rect x="2.5" y="2.5" width="5.5" height="5.5" stroke="currentColor" strokeWidth="1.8" />
              <rect x="16" y="2.5" width="5.5" height="5.5" stroke="currentColor" strokeWidth="1.8" />
              <rect x="2.5" y="16" width="5.5" height="5.5" stroke="currentColor" strokeWidth="1.8" />
              <rect x="16" y="16" width="5.5" height="5.5" stroke="currentColor" strokeWidth="1.8" />
              <path d="M8 8L16 16M16 8L8 16" stroke="currentColor" strokeWidth="1.8" />
              <polygon points="12,7.5 16.5,12 12,16.5 7.5,12" fill="currentColor" />
            </svg>
          </span>
          <span className="brand-copy">
            <span className="brand-title">非光滑无人机</span>
            <span className="brand-sub">Nonsmooth UAV Study Studio</span>
          </span>
        </div>

        <button
          type="button"
          className="icon-btn"
          aria-label={theme === 'dark' ? '切换浅色纸面模式' : '切换深色炭纸模式'}
          title={theme === 'dark' ? '切换浅色模式' : '切换深色模式'}
          onClick={onToggleTheme}
        >
          {theme === 'dark' ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
        </button>
      </div>

      <main className="gate-stage">
        <section className="panel panel--framed gate-card" aria-labelledby="gate-title">
          <div className="gate-card__head">
            <span className="gate-lock-badge" aria-hidden="true">
              <Lock size={18} />
            </span>
            <div>
              <h1 id="gate-title" className="gate-card__title">
                输入访问密码解锁全证明题库、75 篇文献与开放教材原件
              </h1>
              <p className="gate-card__desc">
                站内收录多四旋翼连续时间滞后安全滤波器中英文初稿与完整报告、全部 75 篇本地核验参考文献、硬件预研文档与高校开放教材讲义，所有 PDF 均经 AES-256-GCM 加密，解锁后于浏览器本地内存解密渲染原文高亮局部切片。
              </p>
            </div>
          </div>

          <form className="gate-form" onSubmit={handleSubmit}>
            <div className="gate-field">
              <label className="gate-label" htmlFor="vault-password-input">
                工作台访问密码
              </label>
              <div className="gate-input-wrap">
                <input
                  ref={inputRef}
                  id="vault-password-input"
                  type={showPwd ? 'text' : 'password'}
                  className="gate-input mono"
                  autoComplete="current-password"
                  placeholder="请输入科研工作台统一访问密码"
                  value={password}
                  disabled={submitting}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                />
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={showPwd ? '隐藏密码' : '显示密码'}
                  onClick={() => setShowPwd((v) => !v)}
                >
                  {showPwd ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                </button>
              </div>
            </div>

            <label className="gate-remember">
              <input
                type="checkbox"
                checked={remember}
                disabled={submitting}
                onChange={(e) => setRemember(e.target.checked)}
              />
              <span>记住当前设备解锁状态，可随时在顶栏一键重新锁定</span>
            </label>

            {errorMsg && (
              <div className="gate-error" role="alert">
                {errorMsg}
              </div>
            )}

            <button type="submit" className="btn btn--primary gate-submit" disabled={submitting}>
              <KeyRound size={15} aria-hidden="true" />
              <span>{submitting ? '正在派生密钥并校验…' : '解锁进入全文献题库'}</span>
            </button>
          </form>

          <div className="gate-foot">
            <ShieldCheck size={14} aria-hidden="true" />
            <span>采用 PBKDF2-SHA256 210,000 轮密钥派生与 AES-256-GCM 认证加密，公开仓库中不含任何明文 PDF。</span>
          </div>
        </section>
      </main>
    </div>
  );
}
