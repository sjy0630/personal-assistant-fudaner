/**
 * 手机伴侣轻入口页面（独立单文件 HTML/CSS/JS，由主进程局域网 HTTP 服务直接下发）。
 * 四个页面：今日 / 消息 / 快速收集 / 问一句；支持自动扫码配对、SSE 实时推送、深色模式与滑动手势。
 */
export function renderMobileCompanionHtml(): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>DAWN · 手机伴侣</title>
  <style>
    :root {
      --bg: #f8f5ef;
      --surface: #ffffff;
      --surface-soft: #f2ece1;
      --text: #1f1b18;
      --muted: #5d534a;
      --border: #e4dacb;
      --accent: #a64b2a;
      --accent-soft: #f7e6de;
      --ok: #266b47;
      --ok-soft: #e3f3ea;
      --warn: #9a5b13;
      --warn-soft: #fdf0dd;
      --radius: 14px;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #171412;
        --surface: #221e1b;
        --surface-soft: #2c2622;
        --text: #f3ede5;
        --muted: #b8aba0;
        --border: #3a322c;
        --accent: #e07b53;
        --accent-soft: #3b261e;
        --ok: #5bc28c;
        --ok-soft: #1d3629;
        --warn: #e6a85c;
        --warn-soft: #3a2d1b;
      }
    }
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", sans-serif;
      background: var(--bg);
      color: var(--text);
      font-size: 16px;
      line-height: 1.5;
      padding-bottom: calc(74px + env(safe-area-inset-bottom));
    }
    header {
      position: sticky; top: 0; z-index: 10;
      background: var(--bg);
      border-bottom: 1px solid var(--border);
      padding: 12px 16px;
      display: flex; align-items: center; justify-content: space-between;
    }
    header .brand { font-weight: 700; font-size: 17px; letter-spacing: .02em; }
    header .status { font-size: 12px; color: var(--muted); display: flex; align-items: center; gap: 6px; }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--muted); }
    .dot.live { background: var(--ok); }
    main { padding: 14px 14px 24px; max-width: 640px; margin: 0 auto; }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 14px 16px;
      margin-bottom: 12px;
      transition: transform .16s ease, opacity .16s ease;
    }
    .card h3 { margin: 0 0 6px; font-size: 16px; }
    .muted { color: var(--muted); font-size: 14px; }
    .pill {
      display: inline-block; padding: 2px 9px; border-radius: 999px;
      font-size: 12px; font-weight: 600; background: var(--surface-soft); color: var(--muted);
    }
    .pill.accent { background: var(--accent-soft); color: var(--accent); }
    .pill.ok { background: var(--ok-soft); color: var(--ok); }
    .pill.warn { background: var(--warn-soft); color: var(--warn); }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
    button {
      min-height: 44px; padding: 0 16px; border-radius: 11px;
      border: 1px solid var(--border); background: var(--surface-soft); color: var(--text);
      font-size: 15px; font-weight: 600; cursor: pointer;
    }
    button.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
    button.ok { background: var(--ok); border-color: var(--ok); color: #fff; }
    button:disabled { opacity: .55; cursor: not-allowed; }
    input, textarea {
      width: 100%; min-height: 44px; padding: 10px 12px;
      border-radius: 10px; border: 1px solid var(--border);
      background: var(--surface); color: var(--text); font-size: 16px; font-family: inherit;
    }
    textarea { min-height: 110px; resize: vertical; }
    .field { margin-bottom: 10px; }
    .field label { display: flex; justify-content: space-between; font-size: 13px; color: var(--muted); margin-bottom: 4px; }
    .funnel-bar { height: 8px; border-radius: 999px; background: var(--surface-soft); overflow: hidden; margin-top: 8px; }
    .funnel-bar > span { display: block; height: 100%; background: var(--accent); border-radius: 999px; }
    .chat-list { display: flex; flex-direction: column; gap: 10px; margin-bottom: 12px; }
    .bubble { padding: 11px 14px; border-radius: 14px; max-width: 90%; white-space: pre-wrap; word-break: break-word; }
    .bubble.user { align-self: flex-end; background: var(--accent); color: #fff; }
    .bubble.assistant { align-self: flex-start; background: var(--surface); border: 1px solid var(--border); }
    .composer { display: flex; gap: 8px; position: sticky; bottom: calc(74px + env(safe-area-inset-bottom)); background: var(--bg); padding: 8px 0; }
    .composer input { flex: 1; }
    nav.tabs {
      position: fixed; left: 0; right: 0; bottom: 0;
      background: var(--surface); border-top: 1px solid var(--border);
      display: grid; grid-template-columns: repeat(4, 1fr);
      padding-bottom: env(safe-area-inset-bottom);
      z-index: 20;
    }
    nav.tabs button {
      min-height: 56px; border: none; border-radius: 0; background: transparent;
      color: var(--muted); font-size: 13px; font-weight: 600;
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
    }
    nav.tabs button.active { color: var(--accent); }
    .toast {
      position: fixed; left: 50%; bottom: calc(82px + env(safe-area-inset-bottom));
      transform: translateX(-50%); background: var(--text); color: var(--bg);
      padding: 10px 16px; border-radius: 999px; font-size: 14px; z-index: 40;
      opacity: 0; pointer-events: none; transition: opacity .2s ease;
    }
    .toast.show { opacity: 1; }
    .hidden { display: none !important; }
  </style>
</head>
<body>
  <header>
    <div class="brand">DAWN 旦知</div>
    <div class="status"><span id="liveDot" class="dot"></span><span id="liveText">连接中</span></div>
  </header>

  <main>
    <section id="pairView" class="card hidden">
      <h3>配对桌面端 DAWN</h3>
      <p class="muted">请扫描电脑端「设置 → 手机」中的二维码，或手动输入 6 位配对码。</p>
      <div class="field">
        <label for="pairCodeInput">配对码</label>
        <input id="pairCodeInput" placeholder="例如：A1B2C3" autocomplete="off" />
      </div>
      <button id="pairBtn" class="primary" style="width:100%">确认配对</button>
      <p id="pairErr" class="muted" style="color:var(--accent);margin-top:8px"></p>
    </section>

    <section id="tab-today" class="tab-view hidden"></section>
    <section id="tab-messages" class="tab-view hidden"></section>
    <section id="tab-capture" class="tab-view hidden">
      <div class="card">
        <h3>快速收集群通知</h3>
        <p class="muted">粘贴群通知文字，或直接选一张群通知截图，DAWN 自动提取课程、任务、截止时间和提交方式。</p>
        <div class="field">
          <textarea id="captureText" placeholder="例：各位同学，数据结构下周三晚上 11 点前交 Lab 6 实验报告，打包 zip 上传 eLearning。"></textarea>
        </div>
        <div class="field">
          <label for="captureImage">群通知截图（可选，需桌面端配置支持读图的模型）</label>
          <input id="captureImage" type="file" accept="image/*" />
          <img id="capturePreview" class="hidden" alt="截图预览" style="margin-top:8px;max-width:100%;max-height:180px;border-radius:10px;border:1px solid var(--border)" />
        </div>
        <button id="parseBtn" class="primary" style="width:100%">识别任务字段</button>
      </div>
      <div id="captureResult" class="card hidden">
        <div class="row"><h3>识别结果</h3><span id="captureMissing" class="pill warn hidden"></span></div>
        <div class="field"><label>课程<span id="flagCourse"></span></label><input id="capCourse" /></div>
        <div class="field"><label>任务标题<span id="flagTitle"></span></label><input id="capTitle" /></div>
        <div class="field"><label>截止时间<span id="flagDue"></span></label><input id="capDue" placeholder="YYYY-MM-DD HH:MM" /></div>
        <div class="field"><label>提交方式<span id="flagMethod"></span></label><input id="capMethod" /></div>
        <div class="actions">
          <button id="confirmCapBtn" class="ok" style="flex:1">确认写入目标</button>
          <button id="resetCapBtn">重填</button>
        </div>
      </div>
    </section>
    <section id="tab-ask" class="tab-view hidden">
      <div id="chatList" class="chat-list"></div>
      <div class="composer">
        <input id="askInput" placeholder="问一句，例如：今天还有什么课？" />
        <button id="askBtn" class="primary">发送</button>
      </div>
    </section>
  </main>

  <nav id="tabBar" class="tabs hidden" aria-label="手机伴侣导航">
    <button data-tab="today" class="active">今日</button>
    <button data-tab="messages">消息</button>
    <button data-tab="capture">收集</button>
    <button data-tab="ask">问一句</button>
  </nav>
  <div id="toast" class="toast" role="status"></div>

  <script>
    const TOKEN_KEY = 'dawn_companion_token';
    let token = localStorage.getItem(TOKEN_KEY) || '';
    let activeTab = 'today';
    let sse = null;
    let streamText = '';

    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
    function toast(msg) {
      const el = $('toast'); el.textContent = msg; el.classList.add('show');
      clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('show'), 2400);
    }

    async function api(path, opts = {}) {
      const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
      if (token) headers['Authorization'] = 'Bearer ' + token;
      const res = await fetch(path, Object.assign({}, opts, { headers }));
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        token = ''; localStorage.removeItem(TOKEN_KEY); showPair('设备连接已失效，请重新配对。');
        throw new Error('未配对');
      }
      if (!res.ok) throw new Error(data.error || ('请求失败 ' + res.status));
      return data;
    }

    function showPair(err = '') {
      $('pairView').classList.remove('hidden');
      $('tabBar').classList.add('hidden');
      document.querySelectorAll('.tab-view').forEach((el) => el.classList.add('hidden'));
      $('pairErr').textContent = err;
      $('liveDot').classList.remove('live'); $('liveText').textContent = '未配对';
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
      document.querySelectorAll('.tab-view').forEach((el) => el.classList.add('hidden'));
      $('tab-' + tab).classList.remove('hidden');
      document.querySelectorAll('#tabBar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    }

    document.querySelectorAll('#tabBar button').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    async function pairWithCode(code) {
      const clean = code.trim();
      if (!clean) return;
      $('pairBtn').disabled = true; $('pairErr').textContent = '';
      try {
        const res = await fetch('/api/pair', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: clean, deviceName: navigator.userAgent.includes('iPhone') ? 'iPhone' : navigator.userAgent.includes('Android') ? 'Android 手机' : '手机浏览器' }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || '配对码无效或已过期');
        token = data.token;
        localStorage.setItem(TOKEN_KEY, token);
        history.replaceState({}, '', location.pathname);
        toast('配对成功');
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
      sse.onopen = () => { $('liveDot').classList.add('live'); $('liveText').textContent = '局域网实时同步'; };
      sse.onerror = () => { $('liveDot').classList.remove('live'); $('liveText').textContent = '重连中…'; };
      sse.addEventListener('chat:delta', (e) => {
        try {
          const run = JSON.parse(e.data);
          streamText = run.content || '';
          renderStreamBubble();
        } catch {}
      });
      sse.addEventListener('chat:message', () => { streamText = ''; refreshMessages(); });
      sse.addEventListener('chat:updated', () => { refreshMessages(); });
      sse.addEventListener('changed', () => { refreshToday(); refreshMessages(); });
    }

    async function refreshAll() {
      await Promise.all([refreshToday(), refreshMessages()]);
    }

    async function refreshToday() {
      try {
        const data = await api('/api/today');
        const courses = (data.courses || []).map((c) => '<div class="row" style="padding:6px 0;border-top:1px solid var(--border)"><strong>' + esc(c.name) + '</strong><span class="muted">' + esc(c.start + '–' + c.end + (c.location ? ' · ' + c.location : '')) + '</span></div>').join('') || '<p class="muted">今天没有排课</p>';
        const ddls = (data.deadlines || []).slice(0, 5).map((d) => '<div class="row" style="padding:6px 0;border-top:1px solid var(--border)"><span>' + esc(d.title) + '</span><span class="pill accent">' + esc((d.dueAt || '').slice(5, 16).replace('T', ' ')) + '</span></div>').join('') || '<p class="muted">近期没有未交作业</p>';
        const mails = (data.actionMails || []).length;
        $('tab-today').innerHTML =
          '<div class="card"><div class="row"><h3>今日概览</h3><span class="pill ok">待回复邮件 ' + mails + ' 封</span></div>' +
          '<p class="muted">' + esc(data.date || '') + ' · 自由时段 ' + (data.freeSlots || []).length + ' 段</p></div>' +
          '<div class="card"><h3>今日课程</h3>' + courses + '</div>' +
          '<div class="card"><h3>最近截止</h3>' + ddls + '</div>';
      } catch {}
    }

    let cachedMessages = [];
    async function refreshMessages() {
      try {
        const [msgRes, decRes] = await Promise.all([api('/api/messages?limit=30'), api('/api/decisions')]);
        cachedMessages = msgRes.messages || [];
        const d = decRes;
        const pct = d.budget ? Math.min(100, Math.round((d.spent / d.budget) * 100)) : 0;
        const summaryHtml = '<div class="card">' +
          '<div class="row"><h3>注意力预算</h3><span class="pill accent">打扰 ' + d.interrupted + ' 次</span></div>' +
          '<p class="muted">今天 ' + d.totalEvents + ' 个事件 → ' + d.passedGate + ' 个通过准入 → 只打扰了你 ' + d.interrupted + ' 次</p>' +
          '<div class="funnel-bar"><span style="width:' + pct + '%"></span></div>' +
          '</div>';

        const proactive = cachedMessages.filter((m) => m.role === 'assistant').slice(-10).reverse();
        const cardsHtml = proactive.map((m) => {
          const btns = (m.actions || []).filter((a) => !a.used);
          const actionBtns = btns.length
            ? btns.map((a) => '<button class="' + (a.action === 'submitted' ? 'ok' : a.action === 'ack' ? 'primary' : '') + '" data-mid="' + esc(m.id) + '" data-act="' + esc(a.action) + '" data-payload="' + esc(JSON.stringify(a.payload || {})) + '">' + esc(a.label) + '</button>').join('')
            : '<button class="primary" data-mid="' + esc(m.id) + '" data-act="ack">好</button><button data-mid="' + esc(m.id) + '" data-act="snooze">稍后</button><button class="ok" data-mid="' + esc(m.id) + '" data-act="submitted">已交</button>';
          return '<div class="card swipe-card" data-mid="' + esc(m.id) + '">' +
            '<div class="row"><span class="pill ' + (m.proactive ? 'accent' : '') + '">' + (m.proactive ? '主动提醒' : 'DAWN') + '</span><span class="muted">' + esc((m.createdAt || '').slice(11, 16)) + '</span></div>' +
            '<p style="margin:8px 0 0;white-space:pre-wrap">' + esc(m.content) + '</p>' +
            '<div class="actions">' + actionBtns + '</div>' +
            '</div>';
        }).join('') || '<div class="card"><p class="muted">暂时没有新提醒，一切井井有条。</p></div>';

        $('tab-messages').innerHTML = summaryHtml + cardsHtml;
        bindMessageActions();
        renderChat();
      } catch {}
    }

    function bindMessageActions() {
      $('tab-messages').querySelectorAll('button[data-act]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          try {
            const payload = btn.dataset.payload ? JSON.parse(btn.dataset.payload) : {};
            const res = await api('/api/messages/' + encodeURIComponent(btn.dataset.mid) + '/action', {
              method: 'POST', body: JSON.stringify({ action: btn.dataset.act, payload }),
            });
            toast(res.note || '已同步到桌面端');
            await refreshAll();
          } catch (e) {
            toast(e.message || '操作失败');
            btn.disabled = false;
          }
        });
      });
      $('tab-messages').querySelectorAll('.swipe-card').forEach((card) => {
        const later = card.querySelector('button[data-act="snooze"]');
        const complete = card.querySelector('button[data-act="submitted"]') || card.querySelector('button[data-act="ack"]');
        if (!later && !complete) return;
        card.style.touchAction = 'pan-y';
        const hint = document.createElement('p');
        hint.className = 'muted';
        hint.textContent = [later && '左滑稍后', complete && ('右滑' + complete.textContent)].filter(Boolean).join(' · ');
        card.append(hint);

        let gesture = null;
        const reset = () => {
          gesture = null;
          card.style.transform = '';
        };
        card.addEventListener('pointerdown', (e) => {
          if (e.pointerType !== 'touch' || !e.isPrimary || e.target.closest('button')) return;
          gesture = { id: e.pointerId, x: e.clientX, y: e.clientY };
          card.setPointerCapture(e.pointerId);
        });
        card.addEventListener('pointermove', (e) => {
          if (gesture?.id !== e.pointerId) return;
          const dx = e.clientX - gesture.x;
          const dy = e.clientY - gesture.y;
          const button = dx < 0 ? later : complete;
          if (button && !button.disabled && Math.abs(dx) > Math.abs(dy) * 1.5) {
            card.style.transform = 'translateX(' + Math.max(-48, Math.min(48, dx * 0.4)) + 'px)';
          } else {
            card.style.transform = '';
          }
        });
        card.addEventListener('pointerup', (e) => {
          if (gesture?.id !== e.pointerId) return;
          const dx = e.clientX - gesture.x;
          const dy = e.clientY - gesture.y;
          reset();
          if (Math.abs(dx) >= 64 && Math.abs(dx) > Math.abs(dy) * 1.5) {
            (dx < 0 ? later : complete)?.click();
          }
        });
        card.addEventListener('lostpointercapture', reset);
        card.addEventListener('pointercancel', reset);
      });
    }

    function renderChat() {
      const list = cachedMessages.slice(-20);
      $('chatList').innerHTML = list.map((m) =>
        '<div class="bubble ' + (m.role === 'user' ? 'user' : 'assistant') + '">' + esc(m.content) + '</div>'
      ).join('') + (streamText ? '<div class="bubble assistant" id="streamBubble">' + esc(streamText) + '</div>' : '');
    }

    function renderStreamBubble() {
      let el = $('streamBubble');
      if (!el) {
        el = document.createElement('div'); el.id = 'streamBubble'; el.className = 'bubble assistant';
        $('chatList').appendChild(el);
      }
      el.textContent = streamText;
    }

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

    $('askBtn').addEventListener('click', async () => {
      const text = $('askInput').value.trim();
      if (!text) return;
      $('askInput').value = ''; $('askBtn').disabled = true; $('askBtn').textContent = '思考中…';
      streamText = '正在查询并整理回复…'; renderStreamBubble();
      try {
        await api('/api/chat/send', { method: 'POST', body: JSON.stringify({ text }) });
        streamText = '';
        await refreshMessages();
      } catch (e) { streamText = ''; toast(e.message || '发送失败'); }
      finally { $('askBtn').disabled = false; $('askBtn').textContent = '发送'; }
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
        $('flagCourse').textContent = res.course ? '' : '待确认';
        $('flagTitle').textContent = res.title ? '' : '待确认';
        $('flagDue').textContent = res.dueAt ? '' : '待确认';
        $('flagMethod').textContent = res.method ? '' : '待确认';
        if (res.missing && res.missing.length) {
          $('captureMissing').textContent = '待确认：' + res.missing.join('、');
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
        await refreshToday();
      } catch (e) { toast(e.message || '保存失败'); }
      finally { $('confirmCapBtn').disabled = false; }
    });

    $('resetCapBtn').addEventListener('click', () => { $('captureResult').classList.add('hidden'); });

    const params = new URLSearchParams(location.search);
    const pairParam = params.get('pair');
    if (pairParam) {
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
