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
import { TodayPage } from './pages/Today';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OnboardingPage } from './pages/Onboarding';
import { Avatar, BrandMark, LineIcon } from './theme/DawnIcons';
import { useSidebarLayout } from './theme/useSidebarLayout';

export type Page = 'today' | 'chat' | 'feed' | 'goals' | 'library' | 'search' | 'settings';
const PAGES: readonly Page[] = ['today', 'chat', 'feed', 'goals', 'library', 'search', 'settings'];

const NAV: { page: Page; label: string }[] = [
  { page: 'today', label: '今日' },
  { page: 'chat', label: '对话' },
  { page: 'feed', label: '动态' },
  { page: 'goals', label: '目标' },
  { page: 'library', label: '资源库' },
];

/**
 * 信息架构（PRD §5.0）：今日（校园晨报）+ 一个主对话 + 副页面，顶栏导航（决赛 UI「校园漫步」版）。
 * 任何页面都可以调用 quote() 把对象「引用到对话」；「今日」里的输入框用 startChat() 直接开聊。
 */
export function App() {
  const { layout, toggle } = useSidebarLayout();
  const [page, setPage] = useState<Page>('today');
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
  const [nickname, setNickname] = useState('');
  // 「今日」页输入框里的话：切到对话页后由对话页自己发送（沿用它的发送状态和报错）
  const [chatAutoSend, setChatAutoSend] = useState(0);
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
      setNickname(profile.nickname ?? '');
      setReady(true);
    } catch { setBootError(true); }
  };
  useEffect(() => { void load(); }, []);
  useEffect(() => api.on('chat:cleared', () => { resetWorkspace(); setChatLocation(null); setReferenceDetail(null); }), [resetWorkspace]);
  useEffect(() => {
    if (ready && !onboarding && page !== 'settings') {
      void api.settings.get().then((s) => setDemoMode(!!s.demoMode)).catch(() => undefined);
    }
    if (ready && !onboarding && (page === 'chat' || page === 'today')) void api.profile.get().then((p) => { setAssistantName(p.assistantName); setNickname(p.nickname ?? ''); }).catch(() => undefined);
  }, [ready, onboarding, page]);

  const startChat = (text: string) => {
    if (!navigate('chat')) return;
    workspace.setText(text);
    setChatAutoSend((n) => n + 1);
  };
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
      if (typeof next !== 'string' || !PAGES.includes(next as Page)) return;
      if (navigate(next as Page) && next === 'chat' && typeof id === 'string' && id.trim()) setChatLocation({ id });
    });
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); navigate('search'); } };
    window.addEventListener('keydown', onKey);
    return () => { offNav(); window.removeEventListener('keydown', onKey); };
  }, [navigate]);

  if (!ready) return <main className="page"><h1>DAWN（旦知）</h1>{bootError ? <><p role="alert">无法读取本机配置，请重试。</p><button onClick={() => void load()}>重试</button></> : <p role="status">正在准备你的助理…</p>}</main>;
  if (onboarding) return <OnboardingPage onComplete={() => { setCompleted(true); setOnboarding(false); setPage('today'); }} onClose={completed ? () => { setOnboarding(false); setPage('settings'); } : undefined} />;

  return (
    <div className="app">
      <header className="masthead">
        <div className="masthead-inner">
          <button type="button" className="logo" onClick={() => navigate('today')} aria-label="旦知 DAWN，回到今日">
            <BrandMark /><b>旦知</b><i>Dawn</i>
          </button>
          <nav className="desktop-nav" aria-label="主导航">
            {NAV.map((n) => (
              <button key={n.page} type="button" onClick={() => navigate(n.page)} aria-current={page === n.page ? 'page' : undefined}>{n.label}</button>
            ))}
          </nav>
          <div className="mast-tools">
            {demoMode && (
              <button type="button" className="demo-mode-badge" onClick={() => navigate('settings')} title="当前使用虚构演示数据，点击到「设置 → 开发者」切换或重置">
                演示模式
              </button>
            )}
            <button type="button" className="search-trigger" onClick={() => navigate('search')} aria-current={page === 'search' ? 'page' : undefined} aria-label="搜索（Ctrl K）">
              <LineIcon name="search" /><span className="search-word">搜索</span><kbd>Ctrl K</kbd>
            </button>
            <span className="mast-divider" aria-hidden="true" />
            <button type="button" className="profile-trigger" onClick={() => navigate('settings')} aria-current={page === 'settings' ? 'page' : undefined} aria-label="设置" title="设置">
              <span className="profile-art"><Avatar /></span><span className="profile-name">{nickname.trim() || '设置'}</span><LineIcon name="settings" />
            </button>
          </div>
        </div>
      </header>
      <main className="main">
        <ErrorBoundary scope="page" resetKey={page}>
        {page === 'today' && <TodayPage assistantName={assistantName} nickname={nickname} demoMode={demoMode} open={(ref) => void openReference(ref)} goto={navigate} startChat={startChat} />}
        {page === 'chat' && <ChatPage assistantName={assistantName} location={chatLocation} returnToLatest={() => setChatLocation(null)} todayCollapsed={layout.rightCollapsed} toggleToday={() => toggle('rightCollapsed')} workspace={workspace} openReference={(ref) => void openReference(ref)} goto={navigate} autoSend={chatAutoSend} onAutoSent={() => setChatAutoSend(0)} />}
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
