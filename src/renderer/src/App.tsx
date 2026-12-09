import { Brand } from './components/Brand';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CardRef, ReferenceDetail } from '../../shared/types';
import { api } from './api';
import { ChatPage } from './pages/Chat';
import { ReferenceDialog } from './pages/chat/ReferenceDialog';
import { useChatWorkspace } from './pages/chat/useChatWorkspace';
import { FeedPage } from './pages/Feed';
import { GoalsPage } from './pages/Goals';
import { LibraryPage } from './pages/Library';
import { SearchPage } from './pages/Search';
import { SettingsPage } from './pages/Settings';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OnboardingPage } from './pages/Onboarding';
import { NavIcon } from './theme/NavIcon';
import { useSidebarLayout } from './theme/useSidebarLayout';

export type Page = 'chat' | 'feed' | 'goals' | 'library' | 'search' | 'settings';

const NAV: { page: Page; label: string }[] = [
  { page: 'chat', label: '对话' },
  { page: 'feed', label: '动态' },
  { page: 'goals', label: '目标' },
  { page: 'library', label: '资源' },
  { page: 'search', label: '搜索' },
];

/**
 * 信息架构（PRD §5.0）：一个主对话 + 四个副页面。
 * 任何页面都可以调用 quote() 把对象「引用到对话」。
 */
export function App() {
  const { layout, toggle } = useSidebarLayout();
  const [page, setPage] = useState<Page>('chat');
  const workspace = useChatWorkspace();
  const resetWorkspace = workspace.reset;
  const [pageFocus, setPageFocus] = useState<{ page: 'goals' | 'library' | 'feed'; id: string } | null>(null);
  const [referenceDetail, setReferenceDetail] = useState<{ ref: CardRef; detail: ReferenceDetail } | null>(null);
  const [referenceError, setReferenceError] = useState('');
  const navigationVersion = useRef(0);
  const openingReference = useRef(false);
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState(false);
  const [onboarding, setOnboarding] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [assistantName, setAssistantName] = useState('旦旦');
  const [demoMode, setDemoMode] = useState(false);
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [chatLocation, setChatLocation] = useState<{ id: string } | null>(null);
  const navigate = useCallback((next: Page) => {
    if (next !== page && page === 'settings' && (settingsBusy || (settingsDirty && !window.confirm('设置中有尚未保存的修改，离开后这些修改将丢失。确认离开？')))) return false;
    navigationVersion.current++;
    setChatLocation(null); setPageFocus(null); setReferenceDetail(null); setReferenceError('');
    if (next === page) return true;
    setSettingsDirty(false); setSettingsBusy(false); setPage(next);
    return true;
  }, [page, settingsDirty, settingsBusy]);
  const load = async () => {
    setBootError(false);
    try {
      const [settings, profile] = await Promise.all([api.settings.get(), api.profile.get()]);
      setCompleted(!!settings.onboardingCompleted);
      setOnboarding(!settings.onboardingCompleted);
      setDemoMode(!!settings.demoMode);
      setAssistantName(profile.assistantName);
      setReady(true);
    } catch { setBootError(true); }
  };
  useEffect(() => { void load(); }, []);
  useEffect(() => api.on('chat:cleared', () => { resetWorkspace(); setChatLocation(null); setReferenceDetail(null); }), [resetWorkspace]);
  useEffect(() => {
    if (ready && !onboarding && page !== 'settings') {
      void api.settings.get().then((s) => setDemoMode(!!s.demoMode)).catch(() => undefined);
    }
    if (ready && !onboarding && page === 'chat') void api.profile.get().then((p) => setAssistantName(p.assistantName)).catch(() => undefined);
  }, [ready, onboarding, page]);

  const quote = (ref: CardRef) => {
    if (!navigate('chat')) return;
    workspace.addRef(ref);
    workspace.focusComposer();
  };
  const openReference = async (ref: CardRef) => {
    if (openingReference.current) return;
    openingReference.current = true;
    const version = navigationVersion.current;
    setReferenceError('');
    try {
      const target = await api.references.open({ type: ref.type, id: ref.id });
      if (version !== navigationVersion.current) return;
      if (target.kind === 'detail') setReferenceDetail({ ref, detail: target.detail });
      if (target.kind === 'page' && navigate(target.page)) {
        setPageFocus({ page: target.page, id: target.id });
      }
    } catch {
      if (version === navigationVersion.current) setReferenceError(`暂时无法打开「${ref.title}」。内容可能已被移除，请刷新后重试。`);
    } finally { openingReference.current = false; }
  };

  useEffect(() => {
    const offNav = api.on('navigate', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const { page: next, id } = payload as { page?: unknown; id?: unknown };
      if (typeof next !== 'string' || !['chat', 'feed', 'goals', 'library', 'search', 'settings'].includes(next)) return;
      if (navigate(next as Page) && next === 'chat' && typeof id === 'string' && id.trim()) setChatLocation({ id });
    });
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); navigate('search'); } };
    window.addEventListener('keydown', onKey);
    return () => { offNav(); window.removeEventListener('keydown', onKey); };
  }, [navigate]);

  if (!ready) return <main className="page"><h1>DAWN（旦知）</h1>{bootError ? <><p role="alert">无法读取本机配置，请重试。</p><button onClick={() => void load()}>重试</button></> : <p role="status">正在准备你的助理…</p>}</main>;
  if (onboarding) return <OnboardingPage onComplete={() => { setCompleted(true); setOnboarding(false); setPage('chat'); }} onClose={completed ? () => { setOnboarding(false); setPage('settings'); } : undefined} />;

  return (
    <div className="app">
      <nav className={`nav${layout.leftCollapsed ? ' nav--collapsed' : ''}`} aria-label="主导航">
        <div className="nav-header">
          <div className="nav-brand"><Brand /></div>
          <button className="sidebar-toggle" type="button" onClick={() => toggle('leftCollapsed')} aria-label={layout.leftCollapsed ? '展开左侧栏' : '收起左侧栏'} title={layout.leftCollapsed ? '展开左侧栏' : '收起左侧栏'} aria-expanded={!layout.leftCollapsed} aria-controls="navigation-items">
            <NavIcon name={layout.leftCollapsed ? 'expand-left' : 'collapse-left'} />
          </button>
        </div>
        <p className="nav-caption">懂复旦，也慢慢懂你。</p>
        <div className="nav-menu" id="navigation-items">
        {NAV.map((n) => (
          <button key={n.page} className={page === n.page ? 'nav-item active' : 'nav-item'} onClick={() => navigate(n.page)} title={n.label} aria-label={n.label} aria-current={page === n.page ? 'page' : undefined}>
            <span className="nav-icon"><NavIcon name={n.page} /></span>
            <span className="nav-label">{n.label}</span>
          </button>
        ))}
        </div>
        <div className="nav-spacer" />
        {demoMode && (
          <button
            type="button"
            className="demo-mode-badge"
            onClick={() => navigate('settings')}
            title="当前使用虚构演示数据，点击到「设置 → 开发者」切换或重置"
          >
            演示模式 · 虚构数据
          </button>
        )}
        <button className={page === 'settings' ? 'nav-item active' : 'nav-item'} onClick={() => navigate('settings')} title="设置" aria-label="设置" aria-current={page === 'settings' ? 'page' : undefined}>
          <span className="nav-icon"><NavIcon name="settings" /></span>
          <span className="nav-label">设置</span>
        </button>
      </nav>
      <main className="main">
        <ErrorBoundary scope="page" resetKey={page}>
        {page === 'chat' && <ChatPage assistantName={assistantName} location={chatLocation} returnToLatest={() => setChatLocation(null)} todayCollapsed={layout.rightCollapsed} toggleToday={() => toggle('rightCollapsed')} workspace={workspace} openReference={(ref) => void openReference(ref)} goto={navigate} />}
        {page === 'feed' && <FeedPage quote={quote} focus={pageFocus?.page === 'feed' ? pageFocus : null} />}
        {page === 'goals' && <GoalsPage quote={quote} focus={pageFocus?.page === 'goals' ? pageFocus : null} />}
        {page === 'library' && <LibraryPage quote={quote} focus={pageFocus?.page === 'library' ? pageFocus : null} />}
        {page === 'search' && <SearchPage quote={quote} />}
        {page === 'settings' && <SettingsPage onOpenOnboarding={() => {setSettingsDirty(false);setOnboarding(true);}} onDraftChange={setSettingsDirty} onBusyChange={setSettingsBusy} />}
        </ErrorBoundary>
      </main>
      {referenceDetail && <ReferenceDialog detail={referenceDetail.detail} close={() => { setReferenceDetail(null); setReferenceError(''); }} error={referenceError} open={(ref) => void openReference(ref)} quote={() => quote(referenceDetail.ref)} />}
      {referenceError && !referenceDetail && <div className="reference-error" role="alert">{referenceError}<button type="button" onClick={() => setReferenceError('')}>关闭</button></div>}
    </div>
  );
}
