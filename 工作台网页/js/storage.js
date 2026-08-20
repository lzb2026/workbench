/* ============ 日期工具 ============ */
const Dates = {
  pad2(n) { return String(n).padStart(2, '0'); },
  todayStr() {
    const d = new Date();
    return d.getFullYear() + '-' + Dates.pad2(d.getMonth() + 1) + '-' + Dates.pad2(d.getDate());
  },
  parse(s) { return new Date(s + 'T00:00:00'); }, // 本地时区解析 YYYY-MM-DD
  addDays(s, n) {
    const d = Dates.parse(s);
    d.setDate(d.getDate() + n);
    return d.getFullYear() + '-' + Dates.pad2(d.getMonth() + 1) + '-' + Dates.pad2(d.getDate());
  },
  weekdayCn(s) {
    const names = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    return names[Dates.parse(s).getDay()];
  },
  fmtCn(s) {
    const d = Dates.parse(s);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  },
  timeToMin(t) {
    if (!t) return -1;
    const p = t.split(':');
    return parseInt(p[0], 10) * 60 + parseInt(p[1], 10);
  },
  nowMin() {
    const n = new Date();
    return n.getHours() * 60 + n.getMinutes();
  },
  nowTimeStr() {
    const n = new Date();
    return Dates.pad2(n.getHours()) + ':' + Dates.pad2(n.getMinutes());
  },
  isPast(dateStr, timeStr) {
    if (dateStr < Dates.todayStr()) return true;
    if (dateStr > Dates.todayStr()) return false;
    return Dates.timeToMin(timeStr) <= Dates.nowMin();
  },
  isToday(s) { return s === Dates.todayStr(); }
};

/* ============ 账号模块：注册 / 登录 / 会话 ============ */
const Auth = (() => {
  const ACC_KEY = 'dw_accounts_v1';
  const SESSION_KEY = 'dw_session_v1';

  function getAccounts() {
    try { return JSON.parse(localStorage.getItem(ACC_KEY) || '{}'); } catch (e) { return {}; }
  }
  function saveAccounts(a) {
    try { localStorage.setItem(ACC_KEY, JSON.stringify(a)); } catch (e) { /* 忽略 */ }
  }

  // 密码哈希：优先 Web Crypto（HTTPS/localhost），否则用简单哈希兜底（局域网 HTTP）
  function simpleHash(str) {
    let h = 5381;
    for (let i = 0; i < str.length; i++) { h = ((h << 5) + h + str.charCodeAt(i)) | 0; }
    return 'h' + (h >>> 0).toString(16);
  }
  async function hash(text) {
    if (typeof crypto !== 'undefined' && crypto.subtle && crypto.subtle.digest) {
      try {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
        return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
      } catch (e) { /* 回退 */ }
    }
    return simpleHash(text);
  }

  function setSession(username) {
    try { localStorage.setItem(SESSION_KEY, JSON.stringify({ username: username, at: Date.now() })); } catch (e) { /* 忽略 */ }
  }
  function getSession() {
    try {
      const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      return s && s.username ? s.username : null;
    } catch (e) { return null; }
  }
  function logout() { try { localStorage.removeItem(SESSION_KEY); } catch (e) { /* 忽略 */ } }

  async function register(username, password) {
    const name = String(username || '').trim();
    if (!/^[\w\u4e00-\u9fa5]{2,20}$/.test(name)) throw new Error('用户名需 2-20 位（中英文、数字、下划线）');
    if (String(password).length < 4) throw new Error('密码至少 4 位');
    const acc = getAccounts();
    if (acc[name]) throw new Error('该用户名已被注册');
    const salt = Math.random().toString(36).slice(2) + Date.now().toString(36);
    acc[name] = { salt: salt, hash: await hash(salt + password), createdAt: Date.now() };
    saveAccounts(acc);
    setSession(name);
    return name;
  }
  async function login(username, password) {
    const name = String(username || '').trim();
    const acc = getAccounts();
    const u = acc[name];
    if (!u) throw new Error('用户名不存在');
    const h = await hash(u.salt + password);
    if (h !== u.hash) throw new Error('密码错误');
    setSession(name);
    return name;
  }

  return { register, login, logout, getSession };
})();

/* ============ 任务模板是否在某天发生（重复展开） ============ */
function occursOn(task, dateStr) {
  if (dateStr < task.date) return false;
  if (task.repeatUntil && dateStr > task.repeatUntil) return false;
  switch (task.repeat) {
    case 'daily':
      return true;
    case 'weekdays': {
      const w = Dates.parse(dateStr).getDay();
      return w >= 1 && w <= 5;
    }
    case 'weekly':
      return Dates.parse(dateStr).getDay() === Dates.parse(task.date).getDay();
    case 'monthly':
      return Dates.parse(dateStr).getDate() === Dates.parse(task.date).getDate();
    case 'none':
    default:
      return dateStr === task.date;
  }
}

/* ============ 存储层（数据按登录账号隔离） ============ */
const Store = (() => {
  function keyFor(base) {
    const user = Auth.getSession() || 'local';
    return 'dw_' + user + '_' + base;
  }
  function read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }
  function write(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* 忽略 */ }
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  return {
    getTasks() { return read(keyFor('tasks_v1'), []); },
    saveTasks(list) { write(keyFor('tasks_v1'), list); },

    addTask(data) {
      const list = this.getTasks();
      const task = Object.assign({
        title: '', date: Dates.todayStr(), start: '09:00', end: '',
        remind: 5, repeat: 'none', priority: 'medium', note: '', repeatUntil: '',
        createdAt: Date.now()
      }, data, { id: uid() });
      list.push(task);
      this.saveTasks(list);
      return task;
    },
    updateTask(id, data) {
      const list = this.getTasks();
      const i = list.findIndex(t => t.id === id);
      if (i >= 0) { list[i] = Object.assign({}, list[i], data, { id: id }); this.saveTasks(list); }
      return i >= 0 ? list[i] : null;
    },
    deleteTask(id) {
      this.saveTasks(this.getTasks().filter(t => t.id !== id));
      const done = read(keyFor('done_v1'), {});
      const rem = read(keyFor('reminded_v1'), {});
      let changed = false;
      Object.keys(done).forEach(k => { if (k.startsWith(id + ':')) { delete done[k]; changed = true; } });
      Object.keys(rem).forEach(k => { if (k.startsWith(id + ':')) { delete rem[k]; changed = true; } });
      if (changed) { write(keyFor('done_v1'), done); write(keyFor('reminded_v1'), rem); }
    },

    /* 某天的任务实例 */
    tasksForDate(dateStr) {
      return this.getTasks()
        .filter(t => occursOn(t, dateStr))
        .map(t => Object.assign({}, t, { done: this.isDone(t.id, dateStr) }))
        .sort((a, b) => (a.start || '99:99').localeCompare(b.start || '99:99'));
    },

    /* 完成状态：key = 任务id:日期 */
    isDone(id, dateStr) {
      const done = read(keyFor('done_v1'), {});
      return !!done[id + ':' + dateStr];
    },
    setDone(id, dateStr, done) {
      const map = read(keyFor('done_v1'), {});
      const key = id + ':' + dateStr;
      if (done) { map[key] = Date.now(); } else { delete map[key]; }
      write(keyFor('done_v1'), map);
    },
    toggleDone(id, dateStr) {
      const next = !this.isDone(id, dateStr);
      this.setDone(id, dateStr, next);
      return next;
    },

    /* 提醒状态 */
    wasReminded(id, dateStr) {
      const map = read(keyFor('reminded_v1'), {});
      return !!map[id + ':' + dateStr];
    },
    markReminded(id, dateStr) {
      const map = read(keyFor('reminded_v1'), {});
      map[id + ':' + dateStr] = Date.now();
      write(keyFor('reminded_v1'), map);
    },

    /* 设置 */
    getSettings() {
      return Object.assign({ notif: true, sound: true, defaultRemind: 5 }, read(keyFor('settings_v1'), {}));
    },
    saveSettings(s) { write(keyFor('settings_v1'), s); },

    /* 统计 */
    doneCount(dateStr) {
      const list = this.tasksForDate(dateStr);
      return { total: list.length, done: list.filter(t => t.done).length };
    },
    streak() {
      let n = 0;
      let d = Dates.todayStr();
      for (let i = 0; i < 3650; i++) {
        const c = this.doneCount(d);
        if (c.total > 0 && c.done === c.total) { n++; d = Dates.addDays(d, -1); }
        else break;
      }
      if (n === 0) {
        d = Dates.addDays(Dates.todayStr(), -1);
        for (let i = 0; i < 3650; i++) {
          const c = this.doneCount(d);
          if (c.total > 0 && c.done === c.total) { n++; d = Dates.addDays(d, -1); }
          else break;
        }
      }
      return n;
    },
    weekDone() {
      const out = [];
      for (let i = 6; i >= 0; i--) {
        const d = Dates.addDays(Dates.todayStr(), -i);
        const c = this.doneCount(d);
        out.push({ date: d, label: i === 0 ? '今天' : Dates.weekdayCn(d), total: c.total, done: c.done });
      }
      return out;
    },

    /* 导入导出（当前账号数据） */
    exportData() {
      return JSON.stringify({
        version: 1, exportedAt: new Date().toISOString(),
        tasks: this.getTasks(),
        done: read(keyFor('done_v1'), {}),
        reminded: read(keyFor('reminded_v1'), {}),
        settings: this.getSettings()
      }, null, 2);
    },
    importData(json) {
      const obj = JSON.parse(json);
      if (!obj || !Array.isArray(obj.tasks)) throw new Error('文件格式不正确');
      write(keyFor('tasks_v1'), obj.tasks || []);
      write(keyFor('done_v1'), obj.done || {});
      write(keyFor('reminded_v1'), obj.reminded || {});
      if (obj.settings) write(keyFor('settings_v1'), obj.settings);
    },

    /* 清空当前账号的数据（保留账号本身与其他账号） */
    clearAll() {
      localStorage.removeItem(keyFor('tasks_v1'));
      localStorage.removeItem(keyFor('done_v1'));
      localStorage.removeItem(keyFor('reminded_v1'));
      localStorage.removeItem(keyFor('settings_v1'));
    }
  };
})();