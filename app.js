/* USNA Planner & Tracker — client-side app, persisted to localStorage */

const STORAGE_KEY = 'usnaPlannerData_v1';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SCHOOL_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function todayISO() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

function parseISO(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function formatDateDisplay(dateStr) {
  if (!dateStr) return '';
  const d = parseISO(dateStr);
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

function formatDateShort(dateStr) {
  if (!dateStr) return '';
  const d = parseISO(dateStr);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatTime(t) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

function timeToMinutes(t) {
  if (!t) return 0;
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

function startOfWeek(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  d.setDate(d.getDate() - day);
  return d;
}

function dateToISO(d) {
  const copy = new Date(d);
  copy.setMinutes(copy.getMinutes() - copy.getTimezoneOffset());
  return copy.toISOString().slice(0, 10);
}

function escapeHtml(str) {
  if (str === undefined || str === null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ---------------- Storage ---------------- */

function defaultData() {
  return {
    version: 1,
    profile: { name: '', classYear: '', company: '', major: '', sport: 'Hockey', position: '' },
    fitnessTests: [],
    bodyMetrics: [],
    logs: [],
    classes: [],
    assignments: [],
    events: [],
  };
}

const Store = {
  data: null,
  saveTimer: null,

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      this.data = raw ? Object.assign(defaultData(), JSON.parse(raw)) : defaultData();
    } catch (e) {
      console.error('Failed to load saved data, starting fresh.', e);
      this.data = defaultData();
    }
  },

  save() {
    const indicator = document.getElementById('saveIndicator');
    if (indicator) indicator.textContent = 'Saving…';
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), 200);
  },

  // Writes immediately and cancels any pending debounce. Called on every
  // debounced save and also on tab-close/hide so an edit within the debounce
  // window is never lost.
  flush() {
    clearTimeout(this.saveTimer);
    const indicator = document.getElementById('saveIndicator');
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
      if (indicator) indicator.textContent = 'All changes saved';
    } catch (e) {
      console.error('Save failed', e);
      if (indicator) indicator.textContent = 'Save failed — storage full?';
    }
  },
};

window.addEventListener('pagehide', () => Store.flush());
window.addEventListener('beforeunload', () => Store.flush());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') Store.flush();
});

function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => t.classList.remove('show'), 1800);
}

/* ---------------- Tabs ---------------- */

function initTabs() {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
      if (btn.dataset.tab === 'calendar') Calendar.render();
      if (btn.dataset.tab === 'academics') Academics.render();
      if (btn.dataset.tab === 'profile') Profile.render();
    });
  });
}

/* ---------------- Export / Import ---------------- */

function initBackup() {
  document.getElementById('btnExport').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(Store.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `usna-planner-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup downloaded');
  });

  document.getElementById('btnImport').addEventListener('click', () => {
    document.getElementById('importFile').click();
  });

  document.getElementById('importFile').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!confirm('Import will replace all current data in this planner. Continue?')) return;
        Store.data = Object.assign(defaultData(), parsed);
        Store.save();
        renderAll();
        showToast('Backup imported');
      } catch (err) {
        alert('Could not read that file — it may not be a valid backup.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });
}

function renderAll() {
  Profile.render();
  InputTab.render();
  Academics.render();
  Calendar.render();
}

/* ==================================================================
   PROFILE TAB
   ================================================================== */

const Profile = {
  init() {
    ['name', 'classYear', 'company', 'major', 'sport', 'position'].forEach((f) => {
      const el = document.getElementById(`p-${f}`);
      el.addEventListener('input', () => {
        Store.data.profile[f] = el.value;
        Store.save();
      });
    });

    document.getElementById('btnAddPfa').addEventListener('click', () => {
      document.getElementById('pfa-date').value = todayISO();
      document.getElementById('pfaForm').classList.remove('hidden');
    });
    document.getElementById('btnCancelPfa').addEventListener('click', () => {
      document.getElementById('pfaForm').classList.add('hidden');
    });
    document.getElementById('btnSavePfa').addEventListener('click', () => {
      const date = document.getElementById('pfa-date').value;
      if (!date) { alert('Please enter a date.'); return; }
      Store.data.fitnessTests.push({
        id: uid(),
        date,
        pushups: document.getElementById('pfa-pushups').value,
        curlups: document.getElementById('pfa-curlups').value,
        run: document.getElementById('pfa-run').value,
        plank: document.getElementById('pfa-plank').value,
        score: document.getElementById('pfa-score').value,
        notes: document.getElementById('pfa-notes').value,
      });
      Store.save();
      document.getElementById('pfaForm').classList.add('hidden');
      ['pfa-pushups', 'pfa-curlups', 'pfa-run', 'pfa-plank', 'pfa-score', 'pfa-notes'].forEach(
        (id) => (document.getElementById(id).value = '')
      );
      this.render();
      showToast('PRT/PFA test logged');
    });

    document.getElementById('btnAddBody').addEventListener('click', () => {
      document.getElementById('body-date').value = todayISO();
      document.getElementById('bodyForm').classList.remove('hidden');
    });
    document.getElementById('btnCancelBody').addEventListener('click', () => {
      document.getElementById('bodyForm').classList.add('hidden');
    });
    document.getElementById('btnSaveBody').addEventListener('click', () => {
      const date = document.getElementById('body-date').value;
      if (!date) { alert('Please enter a date.'); return; }
      Store.data.bodyMetrics.push({
        id: uid(),
        date,
        weight: document.getElementById('body-weight').value,
        hr: document.getElementById('body-hr').value,
        notes: document.getElementById('body-notes').value,
      });
      Store.save();
      document.getElementById('bodyForm').classList.add('hidden');
      ['body-weight', 'body-hr', 'body-notes'].forEach((id) => (document.getElementById(id).value = ''));
      this.render();
      showToast('Body metrics logged');
    });

    this.render();
  },

  render() {
    const p = Store.data.profile;
    document.getElementById('p-name').value = p.name || '';
    document.getElementById('p-classYear').value = p.classYear || '';
    document.getElementById('p-company').value = p.company || '';
    document.getElementById('p-major').value = p.major || '';
    document.getElementById('p-sport').value = p.sport || '';
    document.getElementById('p-position').value = p.position || '';

    this.renderWeekSummary();
    this.renderPfaTable();
    this.renderBodyTable();
  },

  renderWeekSummary() {
    const now = new Date();
    const weekStart = startOfWeek(now);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 7);
    const startISO = dateToISO(weekStart);
    const endISO = dateToISO(weekEnd);

    const logsThisWeek = Store.data.logs.filter((l) => l.date >= startISO && l.date < endISO);
    const totalSessions = logsThisWeek.filter((l) => l.type !== 'sleep').length;
    const totalMinutes = logsThisWeek.reduce((sum, l) => {
      const d = Number(l.duration || l.duration2 || 0);
      return sum + (isNaN(d) ? 0 : d);
    }, 0);
    const sleepEntries = logsThisWeek.filter((l) => l.type === 'sleep' && l.hours !== '' && l.hours != null);
    const avgSleep = sleepEntries.length
      ? (sleepEntries.reduce((s, l) => s + Number(l.hours), 0) / sleepEntries.length).toFixed(1)
      : '—';
    const milesRun = logsThisWeek
      .filter((l) => l.type === 'run')
      .reduce((s, l) => {
        const miles = l.distUnit === 'km' ? Number(l.distance || 0) * 0.621371 : Number(l.distance || 0);
        return s + (isNaN(miles) ? 0 : miles);
      }, 0);
    const hockeySessions = logsThisWeek.filter((l) => l.type === 'hockey').length;

    const assignmentsDue = Store.data.assignments.filter(
      (a) => !a.completed && a.dueDate >= startISO && a.dueDate < endISO
    ).length;

    const tiles = [
      { label: 'Sessions Logged', value: totalSessions },
      { label: 'Training Minutes', value: totalMinutes },
      { label: 'Avg Sleep (hrs)', value: avgSleep },
      { label: 'Miles Run', value: milesRun ? milesRun.toFixed(1) : '0' },
      { label: 'Hockey Sessions', value: hockeySessions },
      { label: 'Assignments Due', value: assignmentsDue },
    ];

    document.getElementById('weekSummaryGrid').innerHTML = tiles
      .map(
        (t) => `<div class="stat-tile"><div class="stat-value">${escapeHtml(t.value)}</div><div class="stat-label">${escapeHtml(t.label)}</div></div>`
      )
      .join('');
  },

  renderPfaTable() {
    const tests = [...Store.data.fitnessTests].sort((a, b) => (a.date < b.date ? 1 : -1));
    const tbody = document.querySelector('#pfaTable tbody');
    tbody.innerHTML = tests
      .map(
        (t) => `<tr>
          <td>${formatDateShort(t.date)}</td>
          <td>${escapeHtml(t.pushups)}</td>
          <td>${escapeHtml(t.curlups)}</td>
          <td>${escapeHtml(t.run)}</td>
          <td>${escapeHtml(t.plank)}</td>
          <td>${escapeHtml(t.score)}</td>
          <td>${escapeHtml(t.notes)}</td>
          <td><button class="row-btn danger" data-del-pfa="${t.id}">✕</button></td>
        </tr>`
      )
      .join('') || `<tr><td colspan="8" class="day-detail-empty">No tests logged yet.</td></tr>`;

    tbody.querySelectorAll('[data-del-pfa]').forEach((btn) => {
      btn.addEventListener('click', () => {
        Store.data.fitnessTests = Store.data.fitnessTests.filter((t) => t.id !== btn.dataset.delPfa);
        Store.save();
        Profile.renderPfaTable();
        Profile.renderTrendCharts();
      });
    });

    this.renderTrendCharts();
  },

  renderBodyTable() {
    const rows = [...Store.data.bodyMetrics].sort((a, b) => (a.date < b.date ? 1 : -1));
    const tbody = document.querySelector('#bodyTable tbody');
    tbody.innerHTML = rows
      .map(
        (r) => `<tr>
          <td>${formatDateShort(r.date)}</td>
          <td>${escapeHtml(r.weight)}${r.weight ? ' lbs' : ''}</td>
          <td>${escapeHtml(r.hr)}${r.hr ? ' bpm' : ''}</td>
          <td>${escapeHtml(r.notes)}</td>
          <td><button class="row-btn danger" data-del-body="${r.id}">✕</button></td>
        </tr>`
      )
      .join('') || `<tr><td colspan="5" class="day-detail-empty">No metrics logged yet.</td></tr>`;

    tbody.querySelectorAll('[data-del-body]').forEach((btn) => {
      btn.addEventListener('click', () => {
        Store.data.bodyMetrics = Store.data.bodyMetrics.filter((r) => r.id !== btn.dataset.delBody);
        Store.save();
        Profile.renderBodyTable();
        Profile.renderTrendCharts();
      });
    });

    this.renderTrendCharts();
  },

  renderTrendCharts() {
    const weightSeries = [...Store.data.bodyMetrics]
      .filter((r) => r.weight !== '' && r.weight != null)
      .sort((a, b) => (a.date > b.date ? 1 : -1))
      .map((r) => ({ x: r.date, y: Number(r.weight) }));
    document.getElementById('bodyTrend').innerHTML = weightSeries.length > 1
      ? sparkline(weightSeries, '#c5a23a', 'lbs')
      : `<div class="day-detail-empty">Log at least two entries to see a weight trend.</div>`;

    const scoreSeries = [...Store.data.fitnessTests]
      .filter((r) => r.score !== '' && r.score != null)
      .sort((a, b) => (a.date > b.date ? 1 : -1))
      .map((r) => ({ x: r.date, y: Number(r.score) }));
    document.getElementById('pfaTrend').innerHTML = scoreSeries.length > 1
      ? sparkline(scoreSeries, '#123a6b', 'score')
      : `<div class="day-detail-empty">Log an overall score on at least two tests to see a trend.</div>`;
  },
};

function sparkline(points, color, unitLabel) {
  const w = 560, h = 60, pad = 6;
  const ys = points.map((p) => p.y);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const range = maxY - minY || 1;
  const stepX = (w - pad * 2) / (points.length - 1 || 1);
  const coords = points.map((p, i) => {
    const x = pad + i * stepX;
    const y = h - pad - ((p.y - minY) / range) * (h - pad * 2);
    return [x, y];
  });
  const path = coords.map((c, i) => (i === 0 ? `M${c[0]},${c[1]}` : `L${c[0]},${c[1]}`)).join(' ');
  const dots = coords
    .map((c, i) => `<circle cx="${c[0]}" cy="${c[1]}" r="2.5" fill="${color}"><title>${escapeHtml(points[i].x)}: ${escapeHtml(points[i].y)} ${unitLabel}</title></circle>`)
    .join('');
  const first = points[0].y, last = points[points.length - 1].y;
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
    <path d="${path}" fill="none" stroke="${color}" stroke-width="2"/>
    ${dots}
  </svg>
  <div style="font-size:11px;color:var(--text-muted);">${escapeHtml(first)} → ${escapeHtml(last)} ${unitLabel} across ${points.length} entries</div>`;
}

/* ==================================================================
   INPUT TAB
   ================================================================== */

const InputTab = {
  currentType: 'workout',

  init() {
    document.getElementById('log-date').value = todayISO();

    document.querySelectorAll('#logTypePicker .type-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#logTypePicker .type-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.currentType = btn.dataset.type;
        this.updateVisibleFields();
      });
    });
    this.updateVisibleFields();

    document.getElementById('btnSaveLog').addEventListener('click', () => this.saveLog());
    document.getElementById('logFilter').addEventListener('change', () => this.render());

    this.render();
  },

  updateVisibleFields() {
    const labels = document.querySelectorAll('#logFormFields label[class*="f-"]');
    labels.forEach((l) => (l.style.display = 'none'));
    document.querySelectorAll(`#logFormFields label.f-${this.currentType}`).forEach((l) => (l.style.display = 'flex'));
  },

  saveLog() {
    const date = document.getElementById('log-date').value;
    if (!date) { alert('Please choose a date.'); return; }
    const type = this.currentType;
    const notes = document.getElementById('log-notes').value;
    const entry = { id: uid(), type, date, notes, createdAt: Date.now() };

    if (type === 'workout') {
      entry.duration = document.getElementById('log-duration').value;
      entry.intensity = document.getElementById('log-intensity').value;
    } else if (type === 'run' || type === 'swim') {
      entry.distance = document.getElementById('log-distance').value;
      entry.distUnit = document.getElementById(type === 'run' ? 'log-distUnit-run' : 'log-distUnit-swim').value;
      entry.duration = document.getElementById('log-duration2').value;
    } else if (type === 'hockey') {
      entry.session = document.getElementById('log-session').value;
      entry.duration = document.getElementById('log-duration').value;
      entry.intensity = document.getElementById('log-intensity').value;
    } else if (type === 'sleep') {
      entry.hours = document.getElementById('log-hours').value;
    }

    Store.data.logs.push(entry);
    Store.save();

    document.getElementById('log-notes').value = '';
    ['log-duration', 'log-duration2', 'log-distance', 'log-hours'].forEach((id) => (document.getElementById(id).value = ''));

    this.render();
    Profile.renderWeekSummary();
    showToast('Entry added');
  },

  detailsFor(l) {
    switch (l.type) {
      case 'workout':
        return `${l.duration || '—'} min · ${l.intensity || ''} intensity`;
      case 'run': {
        let pace = '';
        if (l.distance && l.duration && Number(l.distance) > 0) {
          const paceMin = Number(l.duration) / Number(l.distance);
          pace = ` · ${formatPace(paceMin)}/${l.distUnit}`;
        }
        return `${l.distance || '—'} ${l.distUnit || 'mi'} in ${l.duration || '—'} min${pace}`;
      }
      case 'swim': {
        let pace = '';
        if (l.distance && l.duration && Number(l.distance) > 0) {
          const paceMin = (Number(l.duration) / Number(l.distance)) * 100;
          pace = ` · ${formatPace(paceMin)}/100${l.distUnit}`;
        }
        return `${l.distance || '—'} ${l.distUnit || 'yd'} in ${l.duration || '—'} min${pace}`;
      }
      case 'hockey':
        return `${l.session || 'Practice'} · ${l.duration || '—'} min · ${l.intensity || ''} intensity`;
      case 'sleep':
        return `${l.hours || '—'} hours`;
      default:
        return '';
    }
  },

  typeLabel(type) {
    return { workout: '🏋️ Workout', run: '🏃 Run', swim: '🏊 Swim', hockey: '🏒 Hockey', sleep: '😴 Sleep' }[type] || type;
  },

  render() {
    const filter = document.getElementById('logFilter').value;
    let rows = [...Store.data.logs];
    if (filter !== 'all') rows = rows.filter((l) => l.type === filter);
    rows.sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1));

    const tbody = document.querySelector('#logTable tbody');
    tbody.innerHTML = rows
      .map(
        (l) => `<tr>
          <td>${formatDateShort(l.date)}</td>
          <td>${this.typeLabel(l.type)}</td>
          <td>${escapeHtml(this.detailsFor(l))}</td>
          <td>${escapeHtml(l.notes)}</td>
          <td><button class="row-btn danger" data-del-log="${l.id}">✕</button></td>
        </tr>`
      )
      .join('') || `<tr><td colspan="5" class="day-detail-empty">No entries yet — log your first workout, run, swim, hockey session, or sleep above.</td></tr>`;

    tbody.querySelectorAll('[data-del-log]').forEach((btn) => {
      btn.addEventListener('click', () => {
        Store.data.logs = Store.data.logs.filter((l) => l.id !== btn.dataset.delLog);
        Store.save();
        InputTab.render();
        Profile.renderWeekSummary();
        Calendar.render();
      });
    });
  },
};

function formatPace(minutesFloat) {
  const m = Math.floor(minutesFloat);
  const s = Math.round((minutesFloat - m) * 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/* ==================================================================
   ACADEMICS TAB
   ================================================================== */

const Academics = {
  editingClassId: null,
  editingAssignmentId: null,

  init() {
    document.getElementById('btnAddClass').addEventListener('click', () => {
      this.editingClassId = null;
      this.resetClassForm();
      document.getElementById('classForm').classList.remove('hidden');
    });
    document.getElementById('btnCancelClass').addEventListener('click', () => {
      document.getElementById('classForm').classList.add('hidden');
    });
    document.getElementById('btnSaveClass').addEventListener('click', () => this.saveClass());

    document.getElementById('btnAddAssignment').addEventListener('click', () => {
      this.editingAssignmentId = null;
      this.resetAssignmentForm();
      document.getElementById('assignmentForm').classList.remove('hidden');
    });
    document.getElementById('btnCancelAssignment').addEventListener('click', () => {
      document.getElementById('assignmentForm').classList.add('hidden');
    });
    document.getElementById('btnSaveAssignment').addEventListener('click', () => this.saveAssignment());
    document.getElementById('hideCompleted').addEventListener('change', () => this.renderAssignments());

    this.render();
  },

  resetClassForm() {
    ['c-name', 'c-instructor', 'c-credits', 'c-location', 'c-start', 'c-end'].forEach(
      (id) => (document.getElementById(id).value = '')
    );
    document.getElementById('c-color').value = 'navy';
    document.querySelectorAll('#classForm .days-picker input[type=checkbox]').forEach((cb) => (cb.checked = false));
  },

  saveClass() {
    const name = document.getElementById('c-name').value.trim();
    if (!name) { alert('Please enter a course name.'); return; }
    const days = [...document.querySelectorAll('#classForm .days-picker input[type=checkbox]:checked')].map((cb) => cb.value);
    const cls = {
      id: this.editingClassId || uid(),
      name,
      instructor: document.getElementById('c-instructor').value,
      credits: document.getElementById('c-credits').value,
      location: document.getElementById('c-location').value,
      start: document.getElementById('c-start').value,
      end: document.getElementById('c-end').value,
      color: document.getElementById('c-color').value,
      days,
      grade: '',
    };
    if (this.editingClassId) {
      const existing = Store.data.classes.find((c) => c.id === this.editingClassId);
      cls.grade = existing ? existing.grade : '';
      Store.data.classes = Store.data.classes.map((c) => (c.id === this.editingClassId ? cls : c));
    } else {
      Store.data.classes.push(cls);
    }
    Store.save();
    this.editingClassId = null;
    document.getElementById('classForm').classList.add('hidden');
    this.render();
    Calendar.render();
    showToast('Class saved');
  },

  editClass(id) {
    const c = Store.data.classes.find((x) => x.id === id);
    if (!c) return;
    this.editingClassId = id;
    document.getElementById('c-name').value = c.name;
    document.getElementById('c-instructor').value = c.instructor || '';
    document.getElementById('c-credits').value = c.credits || '';
    document.getElementById('c-location').value = c.location || '';
    document.getElementById('c-start').value = c.start || '';
    document.getElementById('c-end').value = c.end || '';
    document.getElementById('c-color').value = c.color || 'navy';
    document.querySelectorAll('#classForm .days-picker input[type=checkbox]').forEach(
      (cb) => (cb.checked = c.days.includes(cb.value))
    );
    document.getElementById('classForm').classList.remove('hidden');
    document.getElementById('classForm').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  },

  deleteClass(id) {
    if (!confirm('Delete this class? Its assignments will remain but become unassigned.')) return;
    Store.data.classes = Store.data.classes.filter((c) => c.id !== id);
    Store.save();
    this.render();
    Calendar.render();
  },

  resetAssignmentForm() {
    document.getElementById('a-title').value = '';
    document.getElementById('a-due').value = todayISO();
    document.getElementById('a-priority').value = 'Medium';
    document.getElementById('a-notes').value = '';
    this.populateClassSelect();
  },

  populateClassSelect() {
    const sel = document.getElementById('a-class');
    sel.innerHTML =
      '<option value="">— None —</option>' +
      Store.data.classes.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
  },

  saveAssignment() {
    const title = document.getElementById('a-title').value.trim();
    const dueDate = document.getElementById('a-due').value;
    if (!title || !dueDate) { alert('Please enter a title and due date.'); return; }
    const a = {
      id: this.editingAssignmentId || uid(),
      title,
      classId: document.getElementById('a-class').value,
      dueDate,
      priority: document.getElementById('a-priority').value,
      notes: document.getElementById('a-notes').value,
      completed: false,
    };
    if (this.editingAssignmentId) {
      const existing = Store.data.assignments.find((x) => x.id === this.editingAssignmentId);
      a.completed = existing ? existing.completed : false;
      Store.data.assignments = Store.data.assignments.map((x) => (x.id === this.editingAssignmentId ? a : x));
    } else {
      Store.data.assignments.push(a);
    }
    Store.save();
    this.editingAssignmentId = null;
    document.getElementById('assignmentForm').classList.add('hidden');
    this.renderAssignments();
    Calendar.render();
    Profile.renderWeekSummary();
    showToast('Assignment saved');
  },

  toggleAssignment(id) {
    const a = Store.data.assignments.find((x) => x.id === id);
    if (!a) return;
    a.completed = !a.completed;
    Store.save();
    this.renderAssignments();
    Calendar.render();
    Profile.renderWeekSummary();
  },

  deleteAssignment(id) {
    Store.data.assignments = Store.data.assignments.filter((a) => a.id !== id);
    Store.save();
    this.renderAssignments();
    Calendar.render();
  },

  className(classId) {
    const c = Store.data.classes.find((x) => x.id === classId);
    return c ? c.name : '';
  },

  render() {
    this.renderClassList();
    this.renderSchedule();
    this.populateClassSelect();
    this.renderAssignments();
  },

  renderClassList() {
    const list = document.getElementById('classList');
    if (!Store.data.classes.length) {
      list.innerHTML = `<div class="day-detail-empty">No classes added yet.</div>`;
      return;
    }
    list.innerHTML = Store.data.classes
      .map(
        (c) => `<div class="class-card color-${c.color}">
          <div class="class-card-main">
            <div class="cc-name">${escapeHtml(c.name)}</div>
            <div class="cc-meta">${escapeHtml(c.days.join('/'))} · ${c.start ? formatTime(c.start) : '?'}–${c.end ? formatTime(c.end) : '?'} ${c.location ? '· ' + escapeHtml(c.location) : ''} ${c.instructor ? '· ' + escapeHtml(c.instructor) : ''}</div>
          </div>
          <div class="class-card-grade">
            <input type="text" placeholder="Grade" value="${escapeHtml(c.grade || '')}" data-grade-id="${c.id}" maxlength="4">
            <div class="icon-btn-row">
              <button class="row-btn" data-edit-class="${c.id}">Edit</button>
              <button class="row-btn danger" data-del-class="${c.id}">Delete</button>
            </div>
          </div>
        </div>`
      )
      .join('');

    list.querySelectorAll('[data-grade-id]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const c = Store.data.classes.find((x) => x.id === inp.dataset.gradeId);
        if (c) { c.grade = inp.value; Store.save(); }
      });
    });
    list.querySelectorAll('[data-edit-class]').forEach((btn) => {
      btn.addEventListener('click', () => this.editClass(btn.dataset.editClass));
    });
    list.querySelectorAll('[data-del-class]').forEach((btn) => {
      btn.addEventListener('click', () => this.deleteClass(btn.dataset.delClass));
    });
  },

  renderSchedule() {
    const grid = document.getElementById('scheduleGrid');
    const hasSaturday = Store.data.classes.some((c) => c.days.includes('Sat'));
    const days = hasSaturday ? SCHOOL_DAYS : SCHOOL_DAYS.slice(0, 5);
    grid.style.gridTemplateColumns = `repeat(${days.length}, 1fr)`;

    grid.innerHTML = days
      .map((day) => {
        const classesToday = Store.data.classes
          .filter((c) => c.days.includes(day))
          .sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start));
        const blocks = classesToday.length
          ? classesToday
              .map(
                (c) => `<div class="sched-block color-${c.color}">
                  <span class="sb-time">${c.start ? formatTime(c.start) : ''}${c.end ? '–' + formatTime(c.end) : ''}</span>
                  <span class="sb-name">${escapeHtml(c.name)}</span>
                  ${c.location ? `<span class="sb-loc">${escapeHtml(c.location)}</span>` : ''}
                </div>`
              )
              .join('')
          : `<div class="sched-empty">—</div>`;
        return `<div class="sched-day-col"><div class="sched-head">${day}</div>${blocks}</div>`;
      })
      .join('');
  },

  renderAssignments() {
    const hideCompleted = document.getElementById('hideCompleted').checked;
    let list = [...Store.data.assignments];
    if (hideCompleted) list = list.filter((a) => !a.completed);
    list.sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));

    const today = todayISO();
    const overdue = list.filter((a) => a.dueDate < today && !a.completed);
    const upcoming = list.filter((a) => a.dueDate >= today || a.completed);

    const container = document.getElementById('assignmentGroups');
    if (!list.length) {
      container.innerHTML = `<div class="day-detail-empty">No assignments yet.</div>`;
      return;
    }

    const renderRow = (a) => {
      const overdueClass = !a.completed && a.dueDate < today ? 'overdue' : '';
      const completedClass = a.completed ? 'completed' : '';
      return `<div class="assignment-row ${overdueClass} ${completedClass}">
        <input type="checkbox" ${a.completed ? 'checked' : ''} data-toggle-assign="${a.id}">
        <div style="flex:1;">
          <div class="a-title">${escapeHtml(a.title)}</div>
          <div class="a-meta">${escapeHtml(this.className(a.classId))} ${a.classId ? '·' : ''} Due ${formatDateDisplay(a.dueDate)} ${a.notes ? '· ' + escapeHtml(a.notes) : ''}</div>
        </div>
        <span class="priority-pill priority-${a.priority}">${a.priority}</span>
        <button class="row-btn danger" data-del-assign="${a.id}">✕</button>
      </div>`;
    };

    let html = '';
    if (overdue.length) {
      html += `<div class="assignment-group-title">Overdue</div>` + overdue.map(renderRow).join('');
    }
    if (upcoming.length) {
      html += `<div class="assignment-group-title">Upcoming</div>` + upcoming.map(renderRow).join('');
    }
    container.innerHTML = html;

    container.querySelectorAll('[data-toggle-assign]').forEach((cb) => {
      cb.addEventListener('click', () => this.toggleAssignment(cb.dataset.toggleAssign));
    });
    container.querySelectorAll('[data-del-assign]').forEach((btn) => {
      btn.addEventListener('click', () => this.deleteAssignment(btn.dataset.delAssign));
    });
  },
};

/* ==================================================================
   CALENDAR TAB
   ================================================================== */

const Calendar = {
  viewDate: new Date(),
  selectedDate: todayISO(),

  init() {
    document.getElementById('calPrev').addEventListener('click', () => {
      this.viewDate.setMonth(this.viewDate.getMonth() - 1);
      this.render();
    });
    document.getElementById('calNext').addEventListener('click', () => {
      this.viewDate.setMonth(this.viewDate.getMonth() + 1);
      this.render();
    });
    document.getElementById('calToday').addEventListener('click', () => {
      this.viewDate = new Date();
      this.selectedDate = todayISO();
      this.render();
    });
    document.getElementById('btnSaveEvent').addEventListener('click', () => this.saveEvent());
    this.render();
  },

  itemsForDate(dateStr) {
    const d = parseISO(dateStr);
    const dayName = DAY_NAMES[d.getDay()];
    const classes = Store.data.classes
      .filter((c) => c.days.includes(dayName))
      .sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start));
    const assignments = Store.data.assignments.filter((a) => a.dueDate === dateStr);
    const logs = Store.data.logs.filter((l) => l.date === dateStr);
    const events = Store.data.events
      .filter((e) => e.date === dateStr)
      .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
    return { classes, assignments, logs, events };
  },

  saveEvent() {
    const title = document.getElementById('ev-title').value.trim();
    if (!title) { alert('Please enter an event title.'); return; }
    if (!this.selectedDate) { alert('Please select a day on the calendar first.'); return; }
    Store.data.events.push({
      id: uid(),
      title,
      date: this.selectedDate,
      category: document.getElementById('ev-category').value,
      startTime: document.getElementById('ev-start').value,
      endTime: document.getElementById('ev-end').value,
      notes: document.getElementById('ev-notes').value,
    });
    Store.save();
    document.getElementById('ev-title').value = '';
    document.getElementById('ev-start').value = '';
    document.getElementById('ev-end').value = '';
    document.getElementById('ev-notes').value = '';
    this.render();
    showToast('Event added');
  },

  deleteEvent(id) {
    Store.data.events = Store.data.events.filter((e) => e.id !== id);
    Store.save();
    this.render();
  },

  render() {
    const year = this.viewDate.getFullYear();
    const month = this.viewDate.getMonth();
    document.getElementById('calMonthLabel').textContent = this.viewDate.toLocaleDateString(undefined, {
      month: 'long',
      year: 'numeric',
    });

    const firstOfMonth = new Date(year, month, 1);
    const gridStart = new Date(firstOfMonth);
    gridStart.setDate(gridStart.getDate() - firstOfMonth.getDay());

    const cells = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      cells.push(d);
    }

    const todayStr = todayISO();
    const grid = document.getElementById('calGrid');
    grid.innerHTML = cells
      .map((d) => {
        const iso = dateToISO(d);
        const otherMonth = d.getMonth() !== month;
        const { classes, assignments, logs, events } = this.itemsForDate(iso);
        const badges = [];
        if (classes.length) badges.push(`<span class="cal-badge b-class">${classes.length} class${classes.length > 1 ? 'es' : ''}</span>`);
        if (assignments.length) badges.push(`<span class="cal-badge b-assign">${assignments.length} due</span>`);
        if (logs.length) badges.push(`<span class="cal-badge b-log">${logs.length} logged</span>`);
        if (events.length) badges.push(`<span class="cal-badge b-event">${events.length} event${events.length > 1 ? 's' : ''}</span>`);
        const classNames = [
          'cal-day',
          otherMonth ? 'other-month' : '',
          iso === todayStr ? 'today' : '',
          iso === this.selectedDate ? 'selected' : '',
        ].join(' ');
        return `<div class="${classNames}" data-date="${iso}">
          <span class="cal-day-num">${d.getDate()}</span>
          <div class="cal-badges">${badges.join('')}</div>
        </div>`;
      })
      .join('');

    grid.querySelectorAll('.cal-day').forEach((cell) => {
      cell.addEventListener('click', () => {
        this.selectedDate = cell.dataset.date;
        this.render();
      });
    });

    this.renderDayDetail();
    this.renderUpcoming();
  },

  renderDayDetail() {
    const dateStr = this.selectedDate;
    document.getElementById('dayDetailTitle').textContent = dateStr
      ? new Date(parseISO(dateStr)).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
      : 'Select a day';

    const content = document.getElementById('dayDetailContent');
    if (!dateStr) { content.innerHTML = ''; return; }
    const { classes, assignments, logs, events } = this.itemsForDate(dateStr);

    const section = (title, itemsHtml) =>
      `<div class="day-detail-section"><h3>${title}</h3>${itemsHtml || '<div class="day-detail-empty">None</div>'}</div>`;

    const classesHtml = classes
      .map((c) => `<div class="day-detail-item"><span>${escapeHtml(c.name)} ${c.location ? '· ' + escapeHtml(c.location) : ''}</span><span>${c.start ? formatTime(c.start) : ''}–${c.end ? formatTime(c.end) : ''}</span></div>`)
      .join('');

    const assignmentsHtml = assignments
      .map(
        (a) =>
          `<div class="day-detail-item"><span>${escapeHtml(a.title)} ${a.classId ? '(' + escapeHtml(Academics.className(a.classId)) + ')' : ''}</span><span class="priority-pill priority-${a.priority}">${a.priority}</span></div>`
      )
      .join('');

    const logsHtml = logs
      .map((l) => `<div class="day-detail-item"><span>${InputTab.typeLabel(l.type)}</span><span>${escapeHtml(InputTab.detailsFor(l))}</span></div>`)
      .join('');

    const eventsHtml = events
      .map(
        (e) =>
          `<div class="day-detail-item"><span>${escapeHtml(e.title)} <em style="opacity:.7;">(${escapeHtml(e.category)})</em></span><span>${e.startTime ? formatTime(e.startTime) : ''}${e.endTime ? '–' + formatTime(e.endTime) : ''} <button class="row-btn danger" data-del-event="${e.id}">✕</button></span></div>`
      )
      .join('');

    content.innerHTML =
      section('Classes', classesHtml) +
      section('Assignments Due', assignmentsHtml) +
      section('Logged Activity', logsHtml) +
      section('Events', eventsHtml);

    content.querySelectorAll('[data-del-event]').forEach((btn) => {
      btn.addEventListener('click', () => this.deleteEvent(btn.dataset.delEvent));
    });
  },

  renderUpcoming() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const items = [];

    for (let i = 0; i < 7; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() + i);
      const iso = dateToISO(d);
      Store.data.assignments
        .filter((a) => a.dueDate === iso && !a.completed)
        .forEach((a) => items.push({ date: iso, label: `📘 ${a.title} due`, sub: Academics.className(a.classId) }));
      Store.data.events
        .filter((e) => e.date === iso)
        .forEach((e) => items.push({ date: iso, label: `${e.category === 'Hockey Game' ? '🏒' : '📌'} ${e.title}`, sub: e.startTime ? formatTime(e.startTime) : '' }));
    }

    const list = document.getElementById('upcomingList');
    list.innerHTML = items.length
      ? items
          .map(
            (it) => `<div class="upcoming-item">
              <span>${escapeHtml(it.label)}${it.sub ? ' — ' + escapeHtml(it.sub) : ''}</span>
              <span class="upcoming-date">${formatDateShort(it.date)}</span>
            </div>`
          )
          .join('')
      : `<div class="day-detail-empty">Nothing due or scheduled in the next 7 days.</div>`;
  },
};

/* ---------------- Init ---------------- */

document.addEventListener('DOMContentLoaded', () => {
  Store.load();
  initTabs();
  initBackup();
  Profile.init();
  InputTab.init();
  Academics.init();
  Calendar.init();
});
