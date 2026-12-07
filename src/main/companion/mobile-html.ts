/**
 * 手机伴侣轻入口页面（独立单文件 HTML/CSS/JS，由主进程局域网 HTTP 服务直接下发）。
 * 覆盖 F1（消息 / 问一句）与 F2（今日 / 快速收集）完整四栏体验：
 * - 暖色宋体深浅色自适应与手动切换（自动 / 浅色 / 深色）；
 * - 「消息」页：注意力预算漏斗摘要、闭环核实回执卡片、待办提醒右滑已交 / 左滑稍后（带跟手位移）及 44px 快捷按钮；
 * - 「问一句」页：快捷提问筹码、SSE 实时工具步骤进度（chat:tool）与流式增量（chat:delta）、停止生成与回车发送；
 * - 「今日」与「收集」页：课表、整块空闲、本周进度条、DDL 一键「已交」及群通知四要素识别（缺项标「待确认」）。
 */
export function renderMobileCompanionHtml(): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>DAWN 旦知 · 手机伴侣</title>
  <style>
    :root {
      color-scheme: light;
      --bg: #faf9f5;
      --surface: #fffefa;
      --surface-soft: #f0ede5;
      --text: #302c27;
      --muted: #71685d;
      --border: #e2ddd3;
      --accent: #a14f36;
      --accent-soft: #ece1d6;
      --accent-border: #d6b9a8;
      --on-accent: #fffefa;
      --ok: #3f7047;
      --ok-soft: #e3efe5;
      --warn: #9a5b13;
      --warn-soft: #fdf0dd;
      --radius: 14px;
      --font-reading: Georgia, "Songti SC", SimSun, STSong, -apple-system, "PingFang SC", serif;
    }
    :root[data-theme="dark"] {
      color-scheme: dark;
      --bg: #25231f;
      --surface: #2e2a25;
      --surface-soft: #211f1b;
      --text: #eee8dd;
      --muted: #beb3a4;
      --border: #494239;
      --accent: #e0a58d;
      --accent-soft: #44352d;
      --accent-border: #7a5646;
      --on-accent: #2b201a;
      --ok: #a7c3a1;
      --ok-soft: #283829;
      --warn: #e6b47c;
      --warn-soft: #3d3020;
    }
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    body {
      margin: 0;
      font-family: var(--font-reading);
      background: var(--bg);
      color: var(--text);
      font-size: 16px;
      line-height: 1.6;
      padding-bottom: calc(78px + env(safe-area-inset-bottom, 0px));
    }
    header {
      position: sticky; top: 0; z-index: 20;
      background: var(--surface-soft);
      border-bottom: 1px solid var(--border);
      padding: calc(10px + env(safe-area-inset-top, 0px)) 16px 10px;
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
    }
    .brand-group { display: flex; align-items: center; gap: 9px; min-width: 0; }
    header .brand { font-weight: 700; font-size: 17px; letter-spacing: .02em; }
    header .status {
      font-size: 12px; color: var(--muted); display: inline-flex; align-items: center; gap: 5px;
      padding: 2px 9px; border-radius: 999px; background: var(--surface); border: 1px solid var(--border);
    }
    header .status.is-live { color: var(--ok); border-color: var(--ok); }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--muted); }
    .dot.live { background: var(--ok); }
    .theme-btn {
      min-height: 44px; min-width: 44px; padding: 0 12px; font-size: 13px;
      border-radius: 10px; background: var(--surface); border: 1px solid var(--border);
    }
    main { padding: 14px 15px 28px; max-width: 560px; margin: 0 auto; }
    main.is-ask { padding-bottom: 148px; }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 14px 16px;
      margin-bottom: 12px;
    }
    .card h3 { margin: 0 0 6px; font-size: 16px; line-height: 1.4; }
    .muted { color: var(--muted); font-size: 13.5px; line-height: 1.55; }
    .section-label {
      display: flex; justify-content: space-between; align-items: center;
      font-size: 12.5px; font-weight: 600; color: var(--muted); margin: 12px 2px 8px;
    }
    .pill {
      display: inline-flex; align-items: center; padding: 2px 9px; border-radius: 999px;
      font-size: 12px; font-weight: 600; background: var(--surface-soft); color: var(--muted); white-space: nowrap;
    }
    .pill.accent { background: var(--accent-soft); color: var(--accent); }
    .pill.ok { background: var(--ok-soft); color: var(--ok); }
    .pill.warn { background: var(--warn-soft); color: var(--warn); }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .actions { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 12px; }
    .actions.two-col { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    button {
      min-height: 44px; padding: 0 14px; border-radius: 11px; font-family: inherit;
      border: 1px solid var(--border); background: var(--surface-soft); color: var(--text);
      font-size: 14.5px; font-weight: 600; cursor: pointer; touch-action: manipulation;
    }
    button.primary { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
    button.ok { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
    button:disabled { opacity: .52; cursor: not-allowed; }
    input, textarea {
      width: 100%; min-height: 44px; padding: 10px 12px;
      border-radius: 10px; border: 1px solid var(--border);
      background: var(--surface); color: var(--text); font-size: 15.5px; font-family: inherit;
    }
    textarea { min-height: 108px; resize: vertical; line-height: 1.55; }
    .field { margin-bottom: 11px; }
    .field label { display: flex; justify-content: space-between; align-items: center; font-size: 13px; color: var(--muted); margin-bottom: 5px; font-weight: 600; }
    .funnel-bar { height: 8px; border-radius: 999px; background: var(--surface-soft); border: 1px solid var(--border); overflow: hidden; margin-top: 8px; }
    .funnel-bar > span { display: block; height: 100%; background: var(--accent); border-radius: 999px; transition: width .25s ease; }

    /* 左滑稍后 / 右滑已交容器 */
    .swipe-wrap { position: relative; overflow: hidden; border-radius: var(--radius); margin-bottom: 12px; }
    .swipe-bg {
      position: absolute; inset: 0; display: flex; align-items: center; justify-content: space-between;
      padding: 0 18px; font-size: 13px; font-weight: 600;
      background: var(--surface-soft); border: 1px dashed var(--border); border-radius: var(--radius);
      pointer-events: none;
    }
    .swipe-bg .r-hint { color: var(--ok); }
    .swipe-bg .l-hint { color: var(--accent); }
    .swipe-card {
      position: relative; margin-bottom: 0; touch-action: pan-y;
      transition: transform .16s ease;
    }
    .swipe-card.dragging { transition: none; }

    /* 问一句：快捷提问筹码 + 工具步骤进度 + 流式气泡 */
    .chips { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 4px; margin-bottom: 12px; scrollbar-width: none; }
    .chips::-webkit-scrollbar { display: none; }
    .chip {
      min-height: 44px; padding: 0 13px; border-radius: 999px; font-size: 13.5px; font-weight: 500;
      white-space: nowrap; background: var(--surface); border: 1px solid var(--border); flex-shrink: 0;
    }
    .chat-list { display: flex; flex-direction: column; gap: 12px; margin-bottom: 12px; }
    .chat-item { display: flex; flex-direction: column; gap: 4px; }
    .chat-item.user { align-items: flex-end; }
    .chat-meta { font-size: 11.5px; color: var(--muted); }
    .bubble { padding: 11px 14px; border-radius: 14px; max-width: 92%; white-space: pre-wrap; word-break: break-word; line-height: 1.62; }
    .chat-item.user .bubble { background: var(--accent-soft); color: var(--text); border: 1px solid var(--accent-border); }
    .chat-item.assistant .bubble { background: var(--surface); border: 1px solid var(--border); }
    .tool-rail {
      font-size: 12.5px; color: var(--muted); background: var(--surface-soft);
      border: 1px solid var(--border); border-radius: 10px; padding: 7px 11px; max-width: 92%;
    }
    .composer {
      position: fixed; left: 0; right: 0; bottom: calc(60px + env(safe-area-inset-bottom, 0px));
      z-index: 22; background: var(--bg); border-top: 1px solid var(--border); padding: 8px 12px 10px;
    }
    .composer-inner { max-width: 536px; margin: 0 auto; display: flex; gap: 8px; align-items: center; }
    .composer-inner input { flex: 1; }

    nav.tabs {
      position: fixed; left: 0; right: 0; bottom: 0;
      background: var(--surface-soft); border-top: 1px solid var(--border);
      padding: 6px 10px calc(6px + env(safe-area-inset-bottom, 0px));
      z-index: 25;
    }
    .tabs-inner { max-width: 540px; margin: 0 auto; display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
    nav.tabs button {
      position: relative; min-height: 48px; border: 1px solid transparent; border-radius: 11px; background: transparent;
      color: var(--muted); font-size: 13px; font-weight: 600; padding: 4px;
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
    }
    nav.tabs button.active { background: var(--accent-soft); color: var(--accent); border-color: var(--accent-border); }
    .tab-badge {
      position: absolute; top: 4px; right: 12px; min-width: 17px; height: 17px; padding: 0 5px;
      border-radius: 999px; background: var(--accent); color: var(--on-accent); font-size: 11px;
      display: inline-flex; align-items: center; justify-content: center;
    }
    .toast {
      position: fixed; left: 50%; bottom: calc(82px + env(safe-area-inset-bottom, 0px));
      transform: translateX(-50%); background: var(--text); color: var(--bg);
      padding: 10px 16px; border-radius: 999px; font-size: 14px; z-index: 40;
      opacity: 0; pointer-events: none; transition: opacity .2s ease; max-width: 90vw; text-align: center;
    }
    .toast.show { opacity: 1; }
    .hidden { display: none !important; }
  </style>
</head>
<body>
  <header>
    <div class="brand-group">
      <div class="brand" id="brandTitle">DAWN 旦知</div>
      <div class="status" id="liveBadge"><span id="liveDot" class="dot"></span><span id="liveText">连接中</span></div>
    </div>
    <button id="themeBtn" type="button" class="theme-btn">自动</button>
  </header>

  <main id="mainWrap">
    <section id="pairView" class="card hidden">
      <h3>扫码配对桌面端 DAWN</h3>
      <p class="muted">请打开电脑端 DAWN「设置 → 手机」扫描二维码，或直接输入屏幕上的 6 位配对码。</p>
      <div class="field" style="margin-top:12px">
        <label for="pairCodeInput">6 位一次性配对码</label>
        <input id="pairCodeInput" placeholder="例如：A1B2C3" maxlength="8" autocomplete="off" style="text-align:center;font-size:22px;letter-spacing:.2em;font-weight:700" />
      </div>
      <div class="field">
        <label for="pairNameInput">设备备注名称（选填）</label>
        <input id="pairNameInput" placeholder="例如：我的手机" maxlength="30" />
      </div>
      <button id="pairBtn" class="primary" style="width:100%">确认配对连接</button>
      <p id="pairErr" class="muted" style="color:var(--accent);margin-top:8px"></p>
    </section>

    <section id="tab-messages" class="tab-view hidden"></section>
    <section id="tab-ask" class="tab-view hidden">
      <div class="chips" id="askChips">
        <button type="button" class="chip" data-q="这周有哪些作业要交？">这周有哪些作业要交？</button>
        <button type="button" class="chip" data-q="这周 Lab 5 要交，帮我安排一下。">帮我安排 Lab 5</button>
        <button type="button" class="chip" data-q="今天下午哪段有空可以自习？">今天下午哪段有空？</button>
        <button type="button" class="chip" data-q="帮我看看本周目标的进度。">查看本周目标进度</button>
      </div>
      <div id="chatList" class="chat-list"></div>
      <div class="composer">
        <div class="composer-inner">
          <input id="askInput" placeholder="问一句，如：明天第一节课在哪？" />
          <button id="askBtn" type="button" class="primary">发送</button>
          <button id="stopBtn" type="button" class="hidden">停止</button>
        </div>
      </div>
    </section>
    <section id="tab-today" class="tab-view hidden"></section>
    <section id="tab-capture" class="tab-view hidden">
      <div class="card">
        <h3>30 秒快速收集群通知</h3>
        <p class="muted">粘贴班级群文字或上传通知截图，自动提取课程、任务、截止时间和提交方式，缺失字段自动标为「待确认」。</p>
        <div class="chips" style="margin-top:10px">
          <button type="button" class="chip" data-sample="各位同学，数据结构下周三晚上 11 点前交 Lab 6 实验报告，打包 zip 上传 eLearning。">示例 1：完整通知</button>
          <button type="button" class="chip" data-sample="班级群通知：请大家下周三下午 5 点前提交小组读书报告（提交方式稍后发）。">示例 2：缺项待确认</button>
        </div>
        <div class="field">
          <textarea id="captureText" placeholder="粘贴微信 / QQ 班级群作业或活动通知…"></textarea>
        </div>
        <div class="field">
          <label for="captureImage">群通知截图（可选）</label>
          <input id="captureImage" type="file" accept="image/*" />
          <img id="capturePreview" class="hidden" alt="截图预览" style="margin-top:8px;max-width:100%;max-height:180px;border-radius:10px;border:1px solid var(--border)" />
        </div>
        <button id="parseBtn" type="button" class="primary" style="width:100%">识别任务字段</button>
      </div>
      <div id="captureResult" class="card hidden">
        <div class="row"><h3>识别结果</h3><span id="captureMissing" class="pill warn hidden"></span></div>
        <div class="field"><label>所属课程<span id="flagCourse" class="pill warn hidden">待确认</span></label><input id="capCourse" placeholder="未指明课程（可补填）" /></div>
        <div class="field"><label>任务标题<span id="flagTitle" class="pill warn hidden">待确认</span></label><input id="capTitle" /></div>
        <div class="field"><label>截止时间<span id="flagDue" class="pill warn hidden">待确认</span></label><input id="capDue" placeholder="YYYY-MM-DD HH:MM" /></div>
        <div class="field"><label>提交方式<span id="flagMethod" class="pill warn hidden">待确认</span></label><input id="capMethod" placeholder="如：上传 eLearning / 发助教邮箱" /></div>
        <div class="actions two-col">
          <button id="confirmCapBtn" type="button" class="ok">确认写入目标</button>
          <button id="resetCapBtn" type="button">重填</button>
        </div>
      </div>
    </section>
  </main>

  <nav id="tabBar" class="tabs hidden" aria-label="手机伴侣导航">
    <div class="tabs-inner">
      <button type="button" data-tab="messages" class="active"><span>消息</span><span id="msgBadge" class="tab-badge hidden">0</span></button>
      <button type="button" data-tab="ask"><span>问一句</span></button>
      <button type="button" data-tab="today"><span>今日</span></button>
      <button type="button" data-tab="capture"><span>收集</span></button>
    </div>
  </nav>
  <div id="toast" class="toast" role="status"></div>

  <script>
    const TOKEN_KEY = 'dawn_companion_token';
    const THEME_KEY = 'fudaner.theme';
    const TOOL_NAMES = {
      list_deadlines: '查询作业截止时间', list_courses: '读取本学期课程', get_course: '汇总课程信息',
      list_assignments: '查询课程作业', get_assignment: '读取作业要求', list_announcements: '读取课程公告',
      search_mail: '查找相关邮件', get_mail: '读取邮件正文', list_action_required: '查询待处理邮件',
      get_today: '查看今日课表与空闲时段', get_week_schedule: '查询本周课表', list_exams: '查询考试安排',
      list_goals: '查看目标与进度', plan_assignment: '生成作业执行计划', create_plan: '写入目标计划',
      start_background_task: '启动后台整理工单', schedule_followup: '安排截止前提醒'
    };

    let token = localStorage.getItem(TOKEN_KEY) || '';
    let activeTab = 'messages';
    let sse = null;
    let streamText = '';
    let streamSteps = [];
    let assistantName = '旦旦';
    let cachedToday = null;
    let cachedMessages = [];

    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));

    const mediaDark = window.matchMedia('(prefers-color-scheme: dark)');
    let themePref = localStorage.getItem(THEME_KEY) || 'system';
    function applyTheme() {
      const resolved = themePref === 'system' ? (mediaDark.matches ? 'dark' : 'light') : themePref;
      document.documentElement.dataset.theme = resolved;
      $('themeBtn').textContent = themePref === 'system' ? '自动' : themePref === 'light' ? '浅色' : '深色';
    }
    applyTheme();
    mediaDark.addEventListener('change', applyTheme);
    $('themeBtn').addEventListener('click', () => {
      const order = ['system', 'light', 'dark'];
      themePref = order[(order.indexOf(themePref) + 1) % order.length];
      localStorage.setItem(THEME_KEY, themePref);
      applyTheme();
    });

    function toast(msg) {
      const el = $('toast'); el.textContent = msg; el.classList.add('show');
      clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('show'), 2800);
    }

    async function api(path, opts = {}) {
      const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
      if (token) headers['Authorization'] = 'Bearer ' + token;
      const res = await fetch(path, Object.assign({}, opts, { headers }));
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        token = ''; localStorage.removeItem(TOKEN_KEY);
        if (sse) { sse.close(); sse = null; }
        showPair('此设备授权已失效或已在电脑端移除，请重新扫码配对。');
        throw new Error('未配对');
      }
      if (!res.ok) throw new Error(data.error || ('请求失败 ' + res.status));
      return data;
    }

    function showPair(err = '') {
      $('pairView').classList.remove('hidden');
      $('tabBar').classList.add('hidden');
      $('mainWrap').classList.remove('is-ask');
      document.querySelectorAll('.tab-view').forEach((el) => el.classList.add('hidden'));
      $('pairErr').textContent = err;
      $('liveDot').classList.remove('live');
      $('liveBadge').classList.remove('is-live');
      $('liveText').textContent = '未配对';
    }

    function showApp() {
      $('pairView').classList.add('hidden');
      $('tabBar').classList.remove('hidden');
      switchTab(activeTab);
      connectSse();
      refreshAll();
    }

    function switchTab(tab) {
      activeTab = tab;
      $('mainWrap').classList.toggle('is-ask', tab === 'ask');
      document.querySelectorAll('.tab-view').forEach((el) => el.classList.add('hidden'));
      $('tab-' + tab).classList.remove('hidden');
      document.querySelectorAll('#tabBar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
      if (tab === 'ask') window.scrollTo(0, document.body.scrollHeight);
    }

    document.querySelectorAll('#tabBar button').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    function inferDevice() {
      const custom = $('pairNameInput').value.trim();
      if (custom) return custom;
      const ua = navigator.userAgent || '';
      if (/iPhone/i.test(ua)) return 'iPhone 手机浏览器';
      if (/HarmonyOS|Huawei/i.test(ua)) return '华为手机浏览器';
      if (/Android/i.test(ua)) return 'Android 手机浏览器';
      return '手机浏览器';
    }

    async function pairWithCode(code) {
      const clean = code.trim();
      if (!clean) return;
      $('pairBtn').disabled = true; $('pairErr').textContent = '';
      try {
        const res = await fetch('/api/pair', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: clean, deviceName: inferDevice() }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || '配对码无效或已过期');
        token = data.token;
        localStorage.setItem(TOKEN_KEY, token);
        history.replaceState({}, '', location.pathname);
        toast('已配对连接电脑端 DAWN');
        showApp();
      } catch (e) {
        showPair(e.message || '配对失败');
      } finally {
        $('pairBtn').disabled = false;
      }
    }

    $('pairBtn').addEventListener('click', () => pairWithCode($('pairCodeInput').value));

    function connectSse() {
      if (sse) sse.close();
      sse = new EventSource('/api/events?token=' + encodeURIComponent(token));
      sse.onopen = () => {
        $('liveDot').classList.add('live');
        $('liveBadge').classList.add('is-live');
        $('liveText').textContent = '桌面实时同步';
      };
      sse.onerror = () => {
        $('liveDot').classList.remove('live');
        $('liveBadge').classList.remove('is-live');
        $('liveText').textContent = '重连中…';
      };
      sse.addEventListener('revoked', () => {
        token = ''; localStorage.removeItem(TOKEN_KEY);
        sse.close(); sse = null;
        showPair('此设备已在电脑端断开连接，如需继续使用请重新扫码。');
      });
      sse.addEventListener('chat:tool', (e) => {
        try {
          const p = JSON.parse(e.data);
          const name = p && p.call && p.call.name;
          const label = TOOL_NAMES[name] || name || '处理中';
          if (!streamSteps.includes(label)) streamSteps.push(label);
          renderStreamBubble();
        } catch {}
      });
      sse.addEventListener('chat:delta', (e) => {
        try {
          const run = JSON.parse(e.data);
          if (!run) { streamText = ''; streamSteps = []; renderChat(); return; }
          streamText = run.content || '';
          if (Array.isArray(run.toolCalls)) {
            streamSteps = run.toolCalls.map((t) => TOOL_NAMES[t.name] || t.name);
          }
          renderStreamBubble();
        } catch {}
      });
      sse.addEventListener('chat:message', () => { streamText = ''; streamSteps = []; refreshAll(); });
      sse.addEventListener('chat:updated', () => { refreshAll(); });
      sse.addEventListener('changed', () => { refreshAll(); });
    }

    async function refreshAll() {
      try {
        const [todayData, msgRes, decRes] = await Promise.all([
          api('/api/today'),
          api('/api/messages?limit=35'),
          api('/api/decisions'),
        ]);
        cachedToday = todayData;
        cachedMessages = msgRes.messages || [];
        if (todayData.assistantName) assistantName = todayData.assistantName;
        renderToday(todayData);
        renderMessages(todayData, cachedMessages, decRes);
        renderChat();
      } catch {}
    }

    function fmtDue(iso) {
      if (!iso) return '';
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return String(iso).slice(5, 16).replace('T', ' ');
      const hm = d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
      return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hm;
    }

    function renderToday(data) {
      const done = (data.weekProgress && data.weekProgress.done) || 0;
      const total = (data.weekProgress && data.weekProgress.total) || 0;
      const pct = total > 0 ? Math.round((done / total) * 100) : 0;
      const mails = typeof data.mailToReply === 'number' ? data.mailToReply : 0;
      const pendingDdls = (data.deadlines || []).filter((d) => !d.done);
      const badge = $('msgBadge');
      if (pendingDdls.length > 0) { badge.textContent = String(pendingDdls.length); badge.classList.remove('hidden'); }
      else { badge.classList.add('hidden'); }

      const courses = (data.courses || []).map((c) =>
        '<div class="row" style="padding:8px 0;border-top:1px solid var(--border)"><div><strong>' + esc(c.name) + '</strong><div class="muted">' + esc(c.location || '教室待定') + '</div></div><span class="pill accent">' + esc(c.time || '全天') + '</span></div>'
      ).join('') || '<p class="muted">今天没有排课，适合推进实验或自习。</p>';

      const slots = (data.freeSlots || []).map((s) =>
        '<span class="pill" style="margin:4px 6px 0 0">' + esc(s.start + '–' + s.end) + '</span>'
      ).join('') || '<span class="muted">今日日程较满</span>';

      const ddls = (data.deadlines || []).slice(0, 8).map((d) =>
        '<div class="row" style="padding:8px 0;border-top:1px solid var(--border)">' +
        '<div style="min-width:0"><strong style="' + (d.done ? 'text-decoration:line-through;opacity:.7' : '') + '">' + esc((d.course ? d.course + ' · ' : '') + d.title) + '</strong><div class="muted">截止 ' + esc(fmtDue(d.dueAt)) + '</div></div>' +
        (d.done ? '<span class="pill ok">已交</span>' : '<button type="button" class="ok btn-ddl-submit" data-iid="' + esc(d.itemId) + '">已交</button>') +
        '</div>'
      ).join('') || '<p class="muted">近期没有待交作业</p>';

      $('tab-today').innerHTML =
        '<div class="card"><div class="row"><h3>' + esc(data.date || '') + (data.weekNo ? ' · 第 ' + data.weekNo + ' 周' : '') + '</h3><span class="pill accent">待回邮件 ' + mails + ' 封</span></div>' +
        '<div class="row muted" style="margin-top:8px"><span>本周目标任务进度</span><span>' + done + ' / ' + total + '（' + pct + '%）</span></div>' +
        '<div class="funnel-bar"><span style="width:' + pct + '%"></span></div></div>' +
        '<div class="card"><h3>今日课程</h3>' + courses + '</div>' +
        '<div class="card"><h3>可整块支配空闲（≥ 1 小时）</h3><div style="margin-top:4px">' + slots + '</div></div>' +
        '<div class="card"><h3>7 天内截止（DDL）</h3>' + ddls + '</div>';

      $('tab-today').querySelectorAll('.btn-ddl-submit').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true; btn.textContent = '核实中…';
          try {
            const res = await api('/api/items/' + encodeURIComponent(btn.dataset.iid) + '/submit', { method: 'POST', body: '{}' });
            toast(res.note || '已核实提交');
            await refreshAll();
          } catch (e) { toast(e.message || '操作失败'); btn.disabled = false; btn.textContent = '已交'; }
        });
      });
    }

    function renderMessages(todayData, msgs, d) {
      const spent = Number((d.spent || 0).toFixed(1));
      const budget = Number((d.budget || 10).toFixed(1));
      const pct = budget ? Math.min(100, Math.round((spent / budget) * 100)) : 0;
      const pendingDeadlines = (todayData.deadlines || []).filter((x) => !x.done);
      const displayedEvents = Math.max(d.totalEvents || 0, (d.interrupted || 0) + pendingDeadlines.length);

      const summaryHtml = '<div class="card">' +
        '<div class="row"><h3>今天 ' + displayedEvents + ' 个事件，只打扰了你 ' + (d.interrupted || 0) + ' 次</h3><span class="pill accent">预算 ' + spent + '/' + budget + '</span></div>' +
        '<p class="muted" style="margin:4px 0 0">门控自动静默低优通知，仅保留紧急 DDL 与待办变更</p>' +
        '<div class="funnel-bar"><span style="width:' + pct + '%"></span></div>' +
        '</div>';

      const proactive = msgs.filter((m) => m.role === 'assistant' && (m.proactive || (m.actions && m.actions.length > 0))).slice(-12).reverse();
      const confirmations = [];
      const reminderCards = [];
      const coveredItems = new Set();

      proactive.forEach((m) => {
        if ((m.trigger && (m.trigger.indexOf('mobile_submit') === 0 || m.trigger.indexOf('assignment_submitted') >= 0)) || /已经交了|提交完成|提醒已.*取消/.test(m.content || '')) {
          confirmations.push(m);
          return;
        }
        const matchedDdl = pendingDeadlines.find((ddl) => {
          const short = (ddl.title || '').split(/[：:（(]/)[0].trim();
          return (m.cards || []).some((c) => c.type === 'item' && c.id === ddl.itemId) || (m.content || '').includes(ddl.title) || (short.length >= 3 && (m.content || '').includes(short));
        });
        if (matchedDdl) coveredItems.add(matchedDdl.itemId);
        const hasSubmitAction = Boolean(matchedDdl) || (m.actions || []).some((a) => a.action === 'submitted');
        const allUsed = (m.actions || []).length > 0 && m.actions.every((a) => a.used);
        const usedLabel = allUsed ? ((m.actions.find((a) => a.used) || {}).label || '已处理') : '';

        const btnsHtml = usedLabel
          ? '<div style="margin-top:10px"><span class="pill ok">' + esc(usedLabel) + ' · 已同步桌面</span></div>'
          : hasSubmitAction
            ? '<div class="actions"><button type="button" data-mid="' + esc(m.id) + '" data-act="ack">好</button><button type="button" data-mid="' + esc(m.id) + '" data-act="snooze">稍后</button><button type="button" class="ok" data-mid="' + esc(m.id) + '" data-act="submitted" data-iid="' + esc(matchedDdl ? matchedDdl.itemId : '') + '">已交</button></div>'
            : '<div class="actions two-col"><button type="button" data-mid="' + esc(m.id) + '" data-act="ack">好</button><button type="button" data-mid="' + esc(m.id) + '" data-act="snooze">稍后</button></div>';

        reminderCards.push(
          '<div class="swipe-wrap">' +
          '<div class="swipe-bg"><span class="r-hint">' + (hasSubmitAction ? '右滑 → 已交核实' : '右滑 → 知道了') + '</span><span class="l-hint">← 左滑稍后提醒</span></div>' +
          '<div class="card swipe-card" data-mid="' + esc(m.id) + '" data-can-submit="' + (hasSubmitAction ? '1' : '0') + '" data-iid="' + esc(matchedDdl ? matchedDdl.itemId : '') + '">' +
          '<div class="row"><span class="pill accent">' + esc(matchedDdl ? ((matchedDdl.course ? matchedDdl.course + ' · ' : '') + matchedDdl.title) : (assistantName + ' 主动提醒')) + '</span><span class="muted">' + esc(fmtDue(m.createdAt)) + '</span></div>' +
          '<p style="margin:8px 0 0;white-space:pre-wrap">' + esc(m.content) + '</p>' +
          btnsHtml +
          '</div></div>'
        );
      });

      pendingDeadlines.forEach((ddl) => {
        if (coveredItems.has(ddl.itemId)) return;
        reminderCards.push(
          '<div class="swipe-wrap">' +
          '<div class="swipe-bg"><span class="r-hint">右滑 → 已交核实</span><span class="l-hint">← 左滑稍后提醒</span></div>' +
          '<div class="card swipe-card" data-mid="" data-can-submit="1" data-iid="' + esc(ddl.itemId) + '">' +
          '<div class="row"><span class="pill accent">' + esc((ddl.course ? ddl.course + ' · ' : '') + ddl.title) + '</span><span class="muted">截止 ' + esc(fmtDue(ddl.dueAt)) + '</span></div>' +
          '<p style="margin:8px 0 0">交完作业后点下方「已交」（或向右滑动卡片），' + esc(assistantName) + ' 会核实平台状态、自动取消后续提醒并把目标进度 +1。</p>' +
          '<div class="actions"><button type="button" class="ddl-only-ack">好</button><button type="button" data-mid="ddl" data-act="snooze" data-iid="' + esc(ddl.itemId) + '">稍后</button><button type="button" class="ok" data-mid="" data-act="submitted" data-iid="' + esc(ddl.itemId) + '">已交</button></div>' +
          '</div></div>'
        );
      });

      const confirmHtml = confirmations.length
        ? '<div class="section-label"><span>最新闭环回执</span><span>桌面与手机实时同步</span></div>' +
          confirmations.slice(0, 3).map((m) =>
            '<div class="card"><div class="row"><span class="muted">' + esc(assistantName) + ' · ' + esc(fmtDue(m.createdAt)) + '</span><span class="pill ok">已核实闭环</span></div><p style="margin:8px 0 0;white-space:pre-wrap">' + esc(m.content) + '</p></div>'
          ).join('')
        : '';

      const listHeader = '<div class="section-label"><span>待响应提醒</span><span>右滑已交 · 左滑稍后</span></div>';
      const emptyHtml = '<div class="card"><p class="muted" style="margin:0">暂时没有待处理提醒，所有近期作业均已安排妥当。</p></div>';

      $('tab-messages').innerHTML = summaryHtml + confirmHtml + listHeader + (reminderCards.join('') || emptyHtml);
      bindMessageInteractions();
    }

    async function triggerCardAction(mid, act, iid) {
      if (act === 'submitted' && !mid && iid) {
        return api('/api/items/' + encodeURIComponent(iid) + '/submit', { method: 'POST', body: '{}' });
      }
      return api('/api/messages/' + encodeURIComponent(mid || 'none') + '/action', {
        method: 'POST',
        body: JSON.stringify({ action: act, payload: iid ? { itemId: iid } : {} }),
      });
    }

    function bindMessageInteractions() {
      $('tab-messages').querySelectorAll('.ddl-only-ack').forEach((b) => {
        b.addEventListener('click', () => { b.disabled = true; b.textContent = '已知悉'; toast('已确认'); });
      });
      $('tab-messages').querySelectorAll('button[data-act]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          try {
            const res = await triggerCardAction(btn.dataset.mid, btn.dataset.act, btn.dataset.iid);
            toast(res.note || '已同步到桌面端');
            await refreshAll();
          } catch (e) {
            toast(e.message || '操作失败');
            btn.disabled = false;
          }
        });
      });

      $('tab-messages').querySelectorAll('.swipe-card').forEach((card) => {
        let startX = 0, startY = 0, dx = 0, active = false;
        card.addEventListener('pointerdown', (e) => {
          if (e.target.closest('button')) return;
          startX = e.clientX; startY = e.clientY; dx = 0; active = true;
          card.classList.add('dragging');
        });
        card.addEventListener('pointermove', (e) => {
          if (!active) return;
          const curX = e.clientX - startX, curY = e.clientY - startY;
          if (Math.abs(curY) > Math.abs(curX) && Math.abs(curX) < 16) return;
          dx = Math.max(-104, Math.min(104, curX));
          card.style.transform = 'translateX(' + dx + 'px)';
        });
        const finish = async () => {
          if (!active) return;
          active = false;
          card.classList.remove('dragging');
          card.style.transform = '';
          if (Math.abs(dx) < 72) return;
          const canSub = card.dataset.canSubmit === '1';
          const act = dx > 0 ? (canSub ? 'submitted' : 'ack') : 'snooze';
          try {
            const res = await triggerCardAction(card.dataset.mid, act, card.dataset.iid);
            toast(res.note || '已同步到桌面端');
            await refreshAll();
          } catch (err) { toast(err.message || '操作失败'); }
        };
        card.addEventListener('pointerup', finish);
        card.addEventListener('pointercancel', finish);
      });
    }

    function renderChat() {
      const list = cachedMessages.slice(-24);
      $('chatList').innerHTML = list.map((m) => {
        const steps = Array.isArray(m.toolCalls) && m.toolCalls.length
          ? '<div class="tool-rail">已完成 ' + m.toolCalls.length + ' 步：' + esc(m.toolCalls.map((t) => TOOL_NAMES[t.name] || t.name).join(' → ')) + '</div>'
          : '';
        return '<div class="chat-item ' + (m.role === 'user' ? 'user' : 'assistant') + '">' +
          '<div class="chat-meta">' + esc(m.role === 'user' ? '你' : assistantName) + ' · ' + esc(fmtDue(m.createdAt)) + '</div>' +
          steps +
          (m.content ? '<div class="bubble">' + esc(m.content) + '</div>' : '') +
          '</div>';
      }).join('');
      if (streamText || streamSteps.length) renderStreamBubble();
    }

    function renderStreamBubble() {
      let wrap = $('streamWrap');
      if (!wrap) {
        wrap = document.createElement('div');
        wrap.id = 'streamWrap';
        wrap.className = 'chat-item assistant';
        $('chatList').appendChild(wrap);
      }
      const stepHtml = streamSteps.length
        ? '<div class="tool-rail">正在执行：' + esc(streamSteps.join(' → ')) + '</div>'
        : '';
      wrap.innerHTML = '<div class="chat-meta">' + esc(assistantName) + ' · 正在回复…</div>' +
        stepHtml +
        '<div class="bubble">' + esc(streamText || '正在调取校园数据并思考…') + '</div>';
      if (activeTab === 'ask') window.scrollTo(0, document.body.scrollHeight);
    }

    async function sendAsk(textOverride) {
      const text = (textOverride ?? $('askInput').value).trim();
      if (!text || $('askBtn').disabled) return;
      if (!textOverride) $('askInput').value = '';
      $('askBtn').disabled = true;
      $('askBtn').classList.add('hidden');
      $('stopBtn').classList.remove('hidden');
      streamSteps = [];
      streamText = '';
      renderStreamBubble();
      try {
        await api('/api/chat/send', { method: 'POST', body: JSON.stringify({ text }) });
        streamText = ''; streamSteps = [];
        await refreshAll();
      } catch (e) {
        streamText = ''; streamSteps = [];
        toast(e.message || '发送失败');
      } finally {
        $('askBtn').disabled = false;
        $('askBtn').classList.remove('hidden');
        $('stopBtn').classList.add('hidden');
      }
    }

    $('askBtn').addEventListener('click', () => sendAsk());
    $('askInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); sendAsk(); }
    });
    $('stopBtn').addEventListener('click', async () => {
      try { await api('/api/chat/cancel', { method: 'POST', body: '{}' }); toast('已停止生成'); } catch {}
    });
    document.querySelectorAll('#askChips button[data-q]').forEach((b) => {
      b.addEventListener('click', () => sendAsk(b.dataset.q));
    });
    document.querySelectorAll('button[data-sample]').forEach((b) => {
      b.addEventListener('click', () => {
        $('captureText').value = b.dataset.sample;
        $('parseBtn').click();
      });
    });

    let captureImageDataUrl = '';
    $('captureImage').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) { captureImageDataUrl = ''; $('capturePreview').classList.add('hidden'); return; }
      const reader = new FileReader();
      reader.onload = () => {
        captureImageDataUrl = String(reader.result || '');
        $('capturePreview').src = captureImageDataUrl;
        $('capturePreview').classList.remove('hidden');
      };
      reader.readAsDataURL(file);
    });

    $('parseBtn').addEventListener('click', async () => {
      const text = $('captureText').value.trim();
      if (!text && !captureImageDataUrl) { toast('请粘贴通知文字或选择截图'); return; }
      $('parseBtn').disabled = true; $('parseBtn').textContent = '识别中…';
      try {
        const res = await api('/api/capture/parse', {
          method: 'POST',
          body: JSON.stringify({ text, imageDataUrl: captureImageDataUrl || undefined }),
        });
        $('capCourse').value = res.course || '';
        $('capTitle').value = res.title || '';
        $('capDue').value = res.dueAt || '';
        $('capMethod').value = res.method || '';
        $('flagCourse').classList.toggle('hidden', Boolean(res.course));
        $('flagTitle').classList.toggle('hidden', Boolean(res.title));
        $('flagDue').classList.toggle('hidden', Boolean(res.dueAt));
        $('flagMethod').classList.toggle('hidden', Boolean(res.method));
        if (res.missing && res.missing.length) {
          $('captureMissing').textContent = res.missing.length + ' 项待确认';
          $('captureMissing').classList.remove('hidden');
        } else {
          $('captureMissing').classList.add('hidden');
        }
        $('captureResult').classList.remove('hidden');
      } catch (e) { toast(e.message || '识别失败'); }
      finally { $('parseBtn').disabled = false; $('parseBtn').textContent = '识别任务字段'; }
    });

    $('confirmCapBtn').addEventListener('click', async () => {
      const title = $('capTitle').value.trim();
      if (!title) { toast('请填写任务标题'); return; }
      $('confirmCapBtn').disabled = true;
      try {
        await api('/api/capture/confirm', {
          method: 'POST',
          body: JSON.stringify({
            course: $('capCourse').value.trim() || undefined,
            title,
            dueAt: $('capDue').value.trim() || undefined,
            method: $('capMethod').value.trim() || undefined,
          }),
        });
        toast('已写入今日与目标');
        $('captureText').value = '';
        captureImageDataUrl = '';
        $('captureImage').value = '';
        $('capturePreview').classList.add('hidden');
        $('captureResult').classList.add('hidden');
        await refreshAll();
        switchTab('today');
      } catch (e) { toast(e.message || '保存失败'); }
      finally { $('confirmCapBtn').disabled = false; }
    });

    $('resetCapBtn').addEventListener('click', () => { $('captureResult').classList.add('hidden'); });

    const params = new URLSearchParams(location.search);
    const pairParam = params.get('pair');
    if (pairParam) {
      $('pairCodeInput').value = pairParam;
      pairWithCode(pairParam);
    } else if (token) {
      showApp();
    } else {
      showPair();
    }
  </script>
</body>
</html>`;
}
