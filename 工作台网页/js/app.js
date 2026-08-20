/* ============ 界面交互 ============ */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  let currentDate = Dates.todayStr();

  const REPEAT_CN = { none: '仅当天', daily: '每天', weekdays: '工作日', weekly: '每周', monthly: '每月' };
  const PRI_CN = { high: '高', medium: '中', low: '低' };

  /* ---------- 标签页切换 ---------- */
  document.querySelectorAll('.tab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      $('tab-' + btn.dataset.tab).classList.add('active');
      if (btn.dataset.tab === 'stats') renderStats();
      if (btn.dataset.tab === 'plan') renderPlan();
    });
  });
  $('btnSettings').addEventListener('click', () => {
    document.querySelector('.tab[data-tab="settings"]').click();
  });

  /* ---------- 今日视图 ---------- */
  function renderToday() {
    const list = Store.tasksForDate(currentDate);
    const cnt = Store.doneCount(currentDate);

    // 日期标题
    const lbl = $('btnToday');
    lbl.innerHTML = (Dates.isToday(currentDate) ? '今天 · ' : '') + Dates.fmtCn(currentDate) +
      '<span class="sub">' + Dates.weekdayCn(currentDate) + '</span>';

    // 进度
    $('progressLabel').textContent = (Dates.isToday(currentDate) ? '今天' : '这一天') + '已完成 ' + cnt.done + ' / ' + cnt.total;
    const pct = cnt.total ? Math.round(cnt.done / cnt.total * 100) : 0;
    $('progressPct').textContent = pct + '%';
    $('progressFill').style.width = pct + '%';

    // 时间线
    const tl = $('timeline');
    $('emptyToday').classList.toggle('hidden', list.length > 0);
    if (list.length === 0) { tl.innerHTML = ''; return; }
    tl.innerHTML = list.map(t => taskCard(t, currentDate)).join('');
  }

  function taskCard(t, dateStr, planMode) {
    const now = Dates.nowMin();
    const startM = Dates.timeToMin(t.start);
    const endM = t.end ? Dates.timeToMin(t.end) : -1;
    let isNow = false;
    if (Dates.isToday(dateStr)) {
      if (endM > 0) isNow = now >= startM && now <= endM;
      else isNow = now >= startM && now <= startM + 60;
    }
    const overdue = !t.done && Dates.isPast(dateStr, t.start) && Dates.isToday(dateStr) && now > startM + 5;
    const timeText = t.end ? (t.start + ' - ' + t.end) : t.start;

    return '<div class="task p-' + t.priority + (t.done ? ' done' : '') + (isNow ? ' task-now' : '') + '" data-id="' + t.id + '" data-date="' + dateStr + '">' +
      '<button class="chk" data-act="chk" aria-label="完成">✓</button>' +
      '<div class="task-body">' +
        '<div class="task-title">' + esc(t.title) + '</div>' +
        '<div class="task-meta">' +
          '<span class="tag">🕐 ' + timeText + '</span>' +
          (t.repeat !== 'none' ? '<span class="tag repeat">↻ ' + REPEAT_CN[t.repeat] + '</span>' : '') +
          (overdue ? '<span class="tag overdue">已到点</span>' : '') +
          (planMode && !Dates.isToday(dateStr) ? '<span class="tag">' + Dates.fmtCn(dateStr) + ' ' + Dates.weekdayCn(dateStr) + '</span>' : '') +
        '</div>' +
        (t.note ? '<div class="task-note">' + esc(t.note) + '</div>' : '') +
      '</div>' +
      '<div class="task-actions">' +
        '<button class="mini-btn" data-act="edit" aria-label="编辑">✏️</button>' +
        '<button class="mini-btn" data-act="del" aria-label="删除">🗑️</button>' +
      '</div>' +
    '</div>';
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .split('&').join('&amp;')
      .split('<').join('&lt;')
      .split('>').join('&gt;')
      .split('"').join('&quot;')
      .split("'").join('&#39;');
  }

  $('prevDay').addEventListener('click', () => { currentDate = Dates.addDays(currentDate, -1); renderToday(); });
  $('nextDay').addEventListener('click', () => { currentDate = Dates.addDays(currentDate, 1); renderToday(); });
  $('btnToday').addEventListener('click', () => { currentDate = Dates.todayStr(); renderToday(); });

  /* ---------- 任务卡片事件（代理） ---------- */
  ['timeline', 'planList'].forEach(id => {
    $(id).addEventListener('click', e => {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const card = btn.closest('.task');
      if (!card) return;
      const idT = card.dataset.id;
      const act = btn.dataset.act;
      if (act === 'chk') {
        Store.toggleDone(idT, card.dataset.date || currentDate);
        if (id === 'planList') renderPlan(); else renderToday();
        renderStatsIfVisible();
      } else if (act === 'edit') {
        const task = Store.getTasks().find(t => t.id === idT);
        if (task) openModal(task);
      } else if (act === 'del') {
        if (confirm('确定删除「' + (Store.getTasks().find(t => t.id === idT) || {}).title + '」吗？')) {
          Store.deleteTask(idT);
          if (id === 'planList') renderPlan(); else renderToday();
          renderStatsIfVisible();
        }
      }
    });
  });

  /* ---------- 任务弹窗 ---------- */
  const modal = $('modal');
  function openModal(task) {
    $('modalTitle').textContent = task ? '编辑任务' : '添加任务';
    $('fId').value = task ? task.id : '';
    $('fTitle').value = task ? task.title : '';
    $('fDate').value = task ? task.date : currentDate;
    $('fStart').value = task ? task.start : defaultStart();
    $('fEnd').value = task ? (task.end || '') : '';
    $('fPriority').value = task ? task.priority : 'medium';
    $('fRemind').value = task ? String(task.remind) : String(Store.getSettings().defaultRemind);
    $('fRepeat').value = task ? task.repeat : 'none';
    $('fNote').value = task ? (task.note || '') : '';
    modal.classList.remove('hidden');
    $('fTitle').focus();
  }
  function defaultStart() {
    const n = new Date();
    n.setMinutes(0, 0, 0);
    n.setHours(n.getHours() + 1);
    return Dates.pad2(n.getHours()) + ':' + Dates.pad2(n.getMinutes());
  }
  function closeModal() { modal.classList.add('hidden'); }

  $('fabAdd').addEventListener('click', () => openModal(null));
  $('btnPlanAdd').addEventListener('click', () => openModal(null));
  $('btnCancel').addEventListener('click', closeModal);
  modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });

  $('taskForm').addEventListener('submit', e => {
    e.preventDefault();
    const id = $('fId').value;
    const start = $('fStart').value;
    const end = $('fEnd').value;
    if (end && start && end <= start) { alert('结束时间要晚于开始时间哦'); return; }
    const data = {
      title: $('fTitle').value.trim(),
      date: $('fDate').value,
      start: start,
      end: end,
      priority: $('fPriority').value,
      remind: parseInt($('fRemind').value, 10) || 0,
      repeat: $('fRepeat').value,
      note: $('fNote').value.trim()
    };
    if (!data.title) return;
    if (id) Store.updateTask(id, data); else Store.addTask(data);
    closeModal();
    renderToday();
    renderPlan();
    renderStatsIfVisible();

    if (!Store.getSettings().notif || (Notify.notifOk && Notification.permission !== 'granted')) {
      // 静默尝试申请通知权限，让到点提醒可用
      if (Store.getSettings().notif) Notify.requestPermission();
    }
  });

  /* ---------- 计划视图 ---------- */
  function renderPlan() {
    const box = $('planList');
    const groups = [];
    for (let i = 1; i <= 14; i++) {
      const d = Dates.addDays(Dates.todayStr(), i);
      const list = Store.tasksForDate(d);
      if (list.length) groups.push({ date: d, list: list });
    }
    $('emptyPlan').classList.toggle('hidden', groups.length > 0);
    if (!groups.length) { box.innerHTML = ''; return; }
    box.innerHTML = groups.map(g =>
      '<div class="plan-group">' +
        '<div class="plan-date">' + Dates.fmtCn(g.date) + ' · ' + Dates.weekdayCn(g.date) + '</div>' +
        g.list.map(t => taskCard(t, g.date, true)).join('') +
      '</div>'
    ).join('');
  }

  /* ---------- 统计视图 ---------- */
  function renderStatsIfVisible() {
    if (document.querySelector('.tab.active').dataset.tab === 'stats') renderStats();
  }
  function renderStats() {
    const cnt = Store.doneCount(Dates.todayStr());
    const pct = cnt.total ? Math.round(cnt.done / cnt.total * 100) : 0;
    const C = 2 * Math.PI * 52;
    const fill = $('ringFill');
    fill.style.strokeDasharray = C;
    fill.style.strokeDashoffset = C * (1 - pct / 100);
    $('ringPct').textContent = pct + '%';
    $('statStreak').textContent = Store.streak();
    $('statDone').textContent = Store.weekDone().reduce((s, d) => s + d.done, 0);

    const week = Store.weekDone();
    $('weekChart').innerHTML = week.map(d => {
      const h = d.total ? Math.max(4, Math.round(d.done / d.total * 100)) : 4;
      return '<div class="wbar">' +
        '<span class="cnt">' + d.done + '/' + d.total + '</span>' +
        '<div class="col' + (d.done > 0 ? ' done' : '') + '" style="height:' + h + '%"></div>' +
        '<span class="lbl">' + d.label + '</span>' +
      '</div>';
    }).join('');
  }

  /* ---------- 设置 ---------- */
  function renderSettings() {
    const s = Store.getSettings();
    $('setNotif').checked = s.notif;
    $('setSound').checked = s.sound;
    $('setDefaultRemind').value = String(s.defaultRemind);
    updateNotifBtn();
  }
  function updateNotifBtn() {
    const s = Store.getSettings();
    const btn = $('btnNotif');
    btn.textContent = s.notif ? '🔔' : '🔕';
    btn.classList.toggle('off', !s.notif);
    btn.title = s.notif ? '提醒已开启，点击关闭' : '提醒已关闭，点击开启';
  }
  $('setNotif').addEventListener('change', e => {
    const s = Store.getSettings();
    s.notif = e.target.checked;
    Store.saveSettings(s);
    updateNotifBtn();
    if (s.notif) {
      Notify.requestPermission().then(p => {
        if (p === 'unsupported') {
          alert('当前环境（HTTP 局域网）不支持系统通知，提醒将在页面打开时以横幅和提示音显示。部署为 HTTPS 后可获得系统通知。');
        }
      });
    }
  });
  $('setSound').addEventListener('change', e => {
    const s = Store.getSettings(); s.sound = e.target.checked; Store.saveSettings(s);
  });
  $('setDefaultRemind').addEventListener('change', e => {
    const s = Store.getSettings(); s.defaultRemind = parseInt(e.target.value, 10) || 5; Store.saveSettings(s);
  });
  $('btnNotif').addEventListener('click', () => {
    const s = Store.getSettings();
    s.notif = !s.notif;
    Store.saveSettings(s);
    updateNotifBtn();
    if (s.notif) {
      Notify.requestPermission().then(p => {
        if (p === 'unsupported') Notify.showToast('系统通知不可用', '当前为局域网 HTTP，到点会用页面横幅和提示音提醒', 'ℹ️');
      });
    }
  });

  /* ---------- 数据导入导出 ---------- */
  $('btnExport').addEventListener('click', () => {
    const blob = new Blob([Store.exportData()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '工作台备份-' + Dates.todayStr() + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  $('btnImport').addEventListener('click', () => $('importFile').click());
  $('importFile').addEventListener('change', e => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        Store.importData(r.result);
        alert('导入成功！');
        currentDate = Dates.todayStr();
        renderToday(); renderPlan(); renderStats(); renderSettings();
      } catch (err) {
        alert('导入失败：' + err.message);
      }
    };
    r.readAsText(f, 'utf-8');
    e.target.value = '';
  });
  $('btnClear').addEventListener('click', () => {
    if (confirm('确定清空全部任务和记录吗？此操作不可恢复，建议先导出备份。')) {
      Store.clearAll();
      currentDate = Dates.todayStr();
      renderToday(); renderPlan(); renderStats(); renderSettings();
    }
  });

  /* ---------- 每 60 秒刷新时间线高亮 ---------- */
  setInterval(() => {
    if (document.querySelector('.tab.active').dataset.tab === 'today') renderToday();
  }, 60000);

  /* ---------- 登录 / 主应用切换 ---------- */
  let authMode = 'login';
  const authView = $('authView');
  const appEl = $('app');

  function showAuth() {
    authView.classList.remove('hidden');
    appEl.classList.add('hidden');
    $('authErr').textContent = '';
  }
  function showApp(user) {
    authView.classList.add('hidden');
    appEl.classList.remove('hidden');
    $('userBadge').textContent = user;
    renderSettings();
    renderToday();
    renderPlan();
    renderStats();
    Notify.start();
  }

  $('aSwitch').addEventListener('click', () => {
    authMode = authMode === 'login' ? 'register' : 'login';
    $('aSubmit').textContent = authMode === 'login' ? '登 录' : '注 册';
    $('aSwitch').textContent = authMode === 'login' ? '没有账号？立即注册' : '已有账号？直接登录';
    $('authErr').textContent = '';
  });
  $('aSubmit').addEventListener('click', async () => {
    const u = $('aUser').value.trim();
    const p = $('aPass').value;
    $('aSubmit').disabled = true;
    try {
      const user = authMode === 'login' ? await Auth.login(u, p) : await Auth.register(u, p);
      showApp(user);
    } catch (err) {
      $('authErr').textContent = err.message;
    } finally {
      $('aSubmit').disabled = false;
    }
  });
  ['aUser', 'aPass'].forEach(id => {
    $(id).addEventListener('keydown', e => { if (e.key === 'Enter') $('aSubmit').click(); });
  });

  $('btnLogout').addEventListener('click', () => {
    if (confirm('确定退出登录吗？')) { Auth.logout(); location.reload(); }
  });

  // 注册 Service Worker（仅 HTTPS 或 localhost 生效，失败自动忽略）
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  /* ---------- 启动 ---------- */
  const sessionUser = Auth.getSession();
  if (sessionUser) { showApp(sessionUser); } else { showAuth(); }
})();