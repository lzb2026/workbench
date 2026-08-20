/* ============ 提醒模块：通知 + 提示音 + 页面横幅 ============ */
const Notify = (() => {
  const isSecure = location.protocol === 'https:' ||
    location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  const notifOk = 'Notification' in window && isSecure;

  /* ---- 声音：Web Audio 合成提示音（无需音频文件） ---- */
  let audioCtx = null;
  function beep(freq, start, dur, vol) {
    if (!audioCtx) { try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; } }
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, audioCtx.currentTime + start);
    g.gain.exponentialRampToValueAtTime(vol, audioCtx.currentTime + start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + start + dur);
    o.connect(g); g.connect(audioCtx.destination);
    o.start(audioCtx.currentTime + start);
    o.stop(audioCtx.currentTime + start + dur + 0.05);
  }
  function playSound() {
    const s = Store.getSettings();
    if (!s.sound) return;
    if (audioCtx && audioCtx.state === 'suspended') { audioCtx.resume(); }
    beep(880, 0, 0.25, 0.25);
    beep(1174.66, 0.3, 0.35, 0.22);
  }

  /* ---- 权限 ---- */
  async function requestPermission() {
    if (!notifOk) return 'unsupported';
    if (Notification.permission === 'granted') return 'granted';
    if (Notification.permission === 'denied') return 'denied';
    try { return await Notification.requestPermission(); } catch (e) { return 'denied'; }
  }

  /* ---- 页面横幅 ---- */
  let toastTimer = null;
  function showToast(title, sub, icon) {
    const el = document.getElementById('toast');
    el.innerHTML = '<span class="t-icon">' + (icon || '⏰') + '</span>' +
      '<div><div class="t-title"></div><div class="t-sub"></div></div>' +
      '<button class="t-close" aria-label="关闭">✕</button>';
    el.querySelector('.t-title').textContent = title;
    const subEl = el.querySelector('.t-sub');
    subEl.textContent = sub || '';
    el.classList.remove('hidden');
    el.querySelector('.t-close').onclick = hideToast;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, 10000);
  }
  function hideToast() {
    const el = document.getElementById('toast');
    if (el) el.classList.add('hidden');
  }

  /* ---- 系统通知 ---- */
  function systemNotif(title, body) {
    if (!notifOk || Notification.permission !== 'granted') return;
    try {
      const n = new Notification(title, { body: body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' });
      setTimeout(() => n.close(), 15000);
      n.onclick = function () {
        window.focus();
        n.close();
      };
    } catch (e) { /* 忽略 */ }
  }

  /* ---- 触发一次提醒 ---- */
  function fire(task, kind) {
    const title = kind === 'start' ? '任务开始：' + task.title : '即将开始：' + task.title;
    let sub = '时间 ' + (task.start || '') + (task.end ? ' ~ ' + task.end : '');
    if (task.note) sub += ' · ' + task.note;
    showToast(title, sub);
    systemNotif(title, sub);
    playSound();
  }

  /* ---- 检查到点任务（每 30 秒调用） ---- */
  function checkDue() {
    const today = Dates.todayStr();
    const list = Store.tasksForDate(today);
    const now = Dates.nowMin();
    list.forEach(t => {
      if (t.done) return;
      const startMin = Dates.timeToMin(t.start);
      if (startMin < 0) return;
      const target = startMin - (parseInt(t.remind, 10) || 0);
      // 触发窗口：从提醒时刻起，到开始后 5 分钟内
      if (now >= target && now <= startMin + 5) {
        if (!Store.wasReminded(t.id, today)) {
          Store.markReminded(t.id, today);
          fire(t, now < startMin ? 'upcoming' : 'start');
        }
      }
    });
  }

  /* ---- 打开页面时：提示已错过/即将开始的任务 ---- */
  function checkOnLoad() {
    const today = Dates.todayStr();
    const list = Store.tasksForDate(today);
    const now = Dates.nowMin();
    const missed = [];
    const upcoming = [];
    list.forEach(t => {
      if (t.done) return;
      const startMin = Dates.timeToMin(t.start);
      if (startMin < 0) return;
      const target = startMin - (parseInt(t.remind, 10) || 0);
      if (Store.wasReminded(t.id, today)) return;
      if (now > startMin + 5 && now - target <= 90) missed.push(t);
      else if (now >= target && now <= startMin + 5) upcoming.push(t);
    });
    if (missed.length) {
      const names = missed.slice(0, 3).map(t => t.title).join('、');
      showToast('有 ' + missed.length + ' 个任务已到点', names + (missed.length > 3 ? ' 等' : ''), '⏰');
    } else if (upcoming.length) {
      const t = upcoming[0];
      fire(t, now < Dates.timeToMin(t.start) ? 'upcoming' : 'start');
    }
  }

  /* ---- 启动定时检查 ---- */
  function start() {
    checkOnLoad();
    setInterval(checkDue, 30000);
    setInterval(() => { const n = new Date(); const el = document.getElementById('clock'); if (el) el.textContent = Dates.pad2(n.getHours()) + ':' + Dates.pad2(n.getMinutes()); }, 1000);
  }

  return { start, checkDue, fire, showToast, hideToast, playSound, requestPermission, get notifOk() { return notifOk; }, get isSecure() { return isSecure; } };
})();