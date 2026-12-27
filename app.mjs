import { COURSES, validProfile } from './state.mjs';
import { addDays, END_TERM, freshProfile, lectureKey, lectures, localDate, MID_TERM, planLectures, uid } from './planner.mjs';
import { ATTRIBUTES, hunterStats, LECTURE_XP, QUEST_XP, RANKS } from './progression.mjs';

const $ = selector => document.querySelector(selector);
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
const formatDate = (date, options) => new Intl.DateTimeFormat('en-GB', options).format(new Date(date + 'T12:00'));
const prettyDate = date => formatDate(date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const percent = (count, total) => total ? Math.min(100, Math.round(count / total * 100)) : 0;
const pad = value => String(value).padStart(2, '0');
const icon = name => `<span class="icon" aria-hidden="true">${name}</span>`;
const number = value => new Intl.NumberFormat('en').format(value);
const links = {
  Today: { label: 'Overview', icon: 'grid_view' },
  Upcoming: { label: 'Schedule', icon: 'calendar_month' },
  Progress: { label: 'Hunter Progress', icon: 'monitoring' },
  'Exams & quizzes': { label: 'Exams & Quizzes', icon: 'flag' },
};
const subjectIcons = { 'code-xml': 'code', cpu: 'memory', shapes: 'deployed_code', radio: 'wifi_tethering', globe: 'globe' };

let profile;
let revision = 0;
let loaded = false;
let pending = false;
let saving = false;
let syncIssue = '';
let toastTimer;

function toast(message, kind = '') {
  const region = $('#toast');
  clearTimeout(toastTimer);
  region.className = kind;
  region.textContent = message;
  toastTimer = setTimeout(() => { region.textContent = ''; }, 4200);
}

function legacyProfile() {
  try {
    const previous = JSON.parse(localStorage.getItem('studyQuest2'));
    return validProfile(previous) ? previous : null;
  } catch {
    return null;
  }
}

function showSync() {
  const status = $('#system-state');
  status.classList.toggle('interrupted', Boolean(syncIssue));
  status.innerHTML = `<i></i> ${syncIssue ? 'Save interrupted' : saving ? 'Saving' : loaded ? 'System online' : 'Connecting'}`;
  const alert = $('#sync-alert');
  alert.hidden = !syncIssue;
  alert.innerHTML = syncIssue ? `<div>${icon('error')} <span>${syncIssue === 'conflict'
    ? 'Another tab saved newer progress. Back up these changes or load the saved profile.'
    : 'Progress is currently held in this tab. Retry the save or download a backup.'}</span></div>
    <div>${button('backup', 'Download backup', { style: 'quiet' })}${syncIssue === 'conflict'
      ? button('reload', 'Load saved profile') : button('retry', 'Retry')}</div>` : '';
}

async function readProfile() {
  const response = await fetch('/api/hunter', { cache: 'no-store' });
  if (!response.ok) throw new Error('Profile unavailable');
  const data = await response.json();
  if (!Number.isSafeInteger(data.revision) || (data.state !== null && !validProfile(data.state))) {
    throw new Error('Profile unreadable');
  }
  return data;
}

async function initialize(replace = false) {
  try {
    const data = await readProfile();
    const legacy = replace ? null : legacyProfile();
    revision = data.revision;
    profile = data.state ?? legacy ?? freshProfile();
    loaded = true;
    syncIssue = '';
    pending = false;
    if (!data.state && legacy) save();
  } catch {
    profile ??= legacyProfile() ?? freshProfile();
    syncIssue = 'unavailable';
  }

  $('#app').setAttribute('aria-busy', 'false');
  render();
  showSync();
}

function save() {
  pending = true;
  if (loaded && !syncIssue) void flush();
}

async function flush() {
  if (saving || !pending) return;
  saving = true;
  showSync();
  try {
    while (pending) {
      pending = false;
      const response = await fetch('/api/hunter', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: profile, revision }),
      });

      if (response.status === 409) {
        syncIssue = 'conflict';
        pending = true;
        break;
      }
      if (response.status === 428) loaded = false;
      if (!response.ok) throw new Error('Save unavailable');
      revision = (await response.json()).revision;
    }
  } catch {
    pending = true;
    syncIssue = 'unavailable';
  } finally {
    saving = false;
    showSync();
  }
}

async function retry() {
  if (!loaded) {
    if (!pending) {
      await initialize();
      return;
    }
    try {
      const saved = await readProfile();
      if (saved.state) {
        syncIssue = 'conflict';
        showSync();
        return;
      }
      revision = saved.revision;
      loaded = true;
    } catch {
      toast('Progress storage is still unavailable.');
      return;
    }
  }
  syncIssue = '';
  void flush();
}

window.addEventListener('beforeunload', event => {
  if (!pending && !saving) return;
  event.preventDefault();
  event.returnValue = '';
});

function page() {
  try {
    const requested = decodeURIComponent(location.hash.slice(1));
    return Object.hasOwn(links, requested) ? requested : 'Today';
  } catch {
    return 'Today';
  }
}

function button(action, label, { id = '', style = 'quiet', glyph = '', disabled = false } = {}) {
  return `<button type="button" class="button ${style}" data-action="${action}" data-id="${escape(id)}" ${disabled ? 'disabled' : ''}>
    ${glyph ? icon(glyph) : ''}<span>${label}</span></button>`;
}

const subject = id => profile.subjects.find(entry => entry.id === id)?.name ?? '';
const course = id => Object.hasOwn(COURSES, subject(id)) ? COURSES[subject(id)] : null;
const courseName = id => escape(course(id)?.name ?? subject(id));
const courseIcon = id => {
  const meta = course(id);
  return `<span class="course-icon tone-${meta?.color ?? 'violet'}">${icon(subjectIcons[meta?.icon] ?? 'deployed_code')}</span>`;
};
const meter = (amount, total, label) => `<div class="meter" role="progressbar" aria-label="${label}" aria-valuenow="${percent(amount, total)}">
  <span style="--fill:${percent(amount, total)}%"></span></div>`;

function heading(kicker, title, description, extra = '') {
  return `<div class="page-heading"><div><p class="eyebrow">${kicker}</p><h1>${title}</h1><p>${description}</p></div>${extra}</div>`;
}

function panelHeading(glyph, title, aside = '') {
  return `<div class="panel-heading"><div class="panel-title"><span class="panel-icon">${icon(glyph)}</span><h2>${title}</h2></div>${aside}</div>`;
}

function rankEmblem(rank) {
  return `<div class="rank-emblem rank-${rank.grade.toLowerCase()}" aria-label="Rank ${rank.grade}"><b>${rank.grade}</b></div>`;
}

function statusPanel(stats, expanded = false) {
  return `<section class="panel frame status-panel">
    ${panelHeading('shield', 'Hunter Status')}
    <div class="status-id">
      ${rankEmblem(stats.rank)}
      <div><span class="eyebrow">RANK ${stats.rank.grade}</span><h3>Level ${pad(stats.level)}</h3><p>${stats.rank.title}</p></div>
    </div>
    <div class="xp-head"><span>${icon('bolt')} EXPERIENCE</span><strong>${number(stats.xp)} <mark>/ ${number(stats.threshold)} XP</mark></strong></div>
    ${meter(stats.xp, stats.threshold, 'Experience to next level')}
    <div class="status-foot"><span>${icon('whatshot')}<strong>${stats.streak}</strong> day streak</span>
      <span>${icon('check')}<strong>${number(stats.completed)}</strong> lectures cleared</span></div>
    ${expanded ? `<div class="status-foot total-xp"><span>${icon('bolt')}<strong>${number(stats.experience)}</strong> total XP</span>
      <span>${icon('flag')}<strong>${stats.claims}</strong> quests claimed</span></div>` : ''}
  </section>`;
}

function rankPanel(stats) {
  return `<section class="panel frame rank-panel">
    ${panelHeading('military_tech', 'Rank Ascension')}
    <ol class="rank-path" aria-label="Hunter ranks">
      ${RANKS.map(rank => `<li class="${stats.rank.grade === rank.grade ? 'current' : rank.level < stats.level ? 'reached' : 'locked'}"
        ${stats.rank.grade === rank.grade ? 'aria-current="step"' : ''}><span>${rank.grade}</span><small>LV ${pad(rank.level)}</small></li>`).join('')}
    </ol>
    <div class="rank-next">${stats.next
      ? `<span>${icon('lock')} Next rank</span><strong>${stats.next.grade}-Rank at Level ${pad(stats.next.level)}</strong>`
      : `<span>${icon('emoji_events')} Highest rank reached</span><strong>S-Rank</strong>`}</div>
  </section>`;
}

function questState(lec, today, plan) {
  const keys = plan.items.map(({ sid, n }) => lectureKey(sid, n));
  const complete = keys.filter(key => Boolean(lec.done[key])).length;
  const claimedKeys = profile.hunter?.claims?.[today];
  const claimed = Array.isArray(claimedKeys) && claimedKeys.length > 0 && claimedKeys.every(key => lec.done[key] === today);
  return { keys, complete, total: keys.length, claimed, ready: keys.length > 0 && keys.every(key => lec.done[key] === today) };
}

function lectureGroup(id, items, lec) {
  const meta = course(id);
  const cleared = items.filter(item => lec.done[lectureKey(id, item.n)]).length;
  return `<section class="lecture-group">
    <div class="group-head">${courseIcon(id)}<div><h3>${courseName(id)}</h3><p>${cleared} / ${items.length} cleared</p></div>
      ${meta ? `<a class="watch-link" target="_blank" rel="noopener noreferrer" href="https://learnspace.site/sem2/${meta.path}">Watch ${icon('arrow_outward')}</a>` : ''}
    </div>
    ${items.map(({ n }) => {
      const key = lectureKey(id, n);
      const complete = Boolean(lec.done[key]);
      return `<div class="lecture-row ${complete ? 'completed' : ''}">
        <button type="button" class="tick" data-action="lecture" data-id="${escape(key)}" aria-pressed="${complete}"
          aria-label="Watched lecture ${n}, ${courseName(id)}">${complete ? icon('check') : ''}</button>
        <div class="lecture-name"><strong>Lecture ${pad(n)}</strong>${lec.part[key] && !complete ? '<small>Partly watched</small>' : ''}</div>
        ${!complete ? `<span class="reward">+${LECTURE_XP} XP</span><div class="lecture-actions">
          ${button('partial', 'Partial', { id: key })}${button('move', 'Move', { id: key })}</div>` : '<span class="reward earned">Cleared</span>'}
      </div>`;
    }).join('')}
  </section>`;
}

function overview(lec, stats, today, planned) {
  const dayPlan = planned.schedule[0];
  const quest = questState(lec, today, dayPlan);
  return `<section class="hero frame">
    <div class="hero-art"></div><div class="hero-grid"></div>
    <div class="hero-copy">
      <div class="hero-label"><span class="signal-diamond"></span> SYSTEM NOTIFICATION</div>
      <h1>Awaken,<br><em>Hunter.</em></h1>
      <p>Clear your lectures. Gain experience. Rise through the ranks.</p>
      ${button('quest', 'View daily quest', { style: 'primary', glyph: 'arrow_forward' })}
    </div>
  </section>
  <div class="dashboard overview-layout">
    <div class="dashboard-main">
      <section id="daily-quest" tabindex="-1" class="panel frame quest-panel">
        ${panelHeading('target', 'Daily Quest', `<span class="tag ${quest.claimed ? 'complete-tag' : 'active-tag'}">
          <i></i> ${quest.claimed ? 'CLEARED' : quest.ready ? 'REWARD READY' : quest.total ? 'IN PROGRESS' : 'REST DAY'}</span>`)}
        <div class="quest-content">
          <div class="quest-intro"><div><h3>Training of the Hunter</h3><p>Complete today’s assigned lectures.</p></div>
            <strong>${pad(quest.complete)} <span>/ ${pad(quest.total)}</span></strong></div>
          ${meter(quest.complete, quest.total, 'Today’s lectures cleared')}
          <div class="quest-reward"><span>${icon('bolt')} <span>Clear reward</span> <strong>+${QUEST_XP} XP</strong></span>
            ${quest.claimed ? '<small>Claimed</small>' : quest.ready ? button('claim', 'Claim reward', { style: 'primary' }) : `<small>${icon('lock')} ${quest.total ? 'Locked' : 'Unavailable'}</small>`}</div>
        </div>
      </section>
      ${dayPlan.revision.map(quiz => `<div class="notice">${icon('flag')}<span>Review ${courseName(quiz.sid)} for tomorrow’s quiz. ${escape(quiz.topics)}</span></div>`).join('')}
      <div class="section-heading"><div><p class="eyebrow">TODAY’S PLAN</p><h2>Lecture Objectives</h2></div>
        ${button('settings', 'Study time', { glyph: 'settings' })}</div>
      ${Object.keys(lec.subs).map(id => {
        const items = dayPlan.items.filter(item => item.sid === id);
        return items.length ? lectureGroup(id, items, lec) : '';
      }).join('') || '<div class="panel empty">No lectures are scheduled for today.</div>'}
      <div class="section-actions">${button('regenerate', 'Regenerate plan', { glyph: 'refresh' })}</div>
      ${planned.warnings.map(reason => `<div class="notice">${icon('error')}<span>${escape(reason)}</span></div>`).join('')}
    </div>
    <aside class="dashboard-side" aria-label="Hunter progression">
      ${statusPanel(stats)}
      ${rankPanel(stats)}
      <a class="status-link" href="#Progress">View full Hunter profile ${icon('arrow_forward')}</a>
    </aside>
  </div>`;
}

function ranges(numbers) {
  const parts = [];
  for (const number of [...numbers].sort((a, b) => a - b)) {
    const tail = parts.at(-1);
    if (tail && number === tail[1] + 1) tail[1] = number;
    else parts.push([number, number]);
  }
  return parts.map(([start, end]) => start === end ? start : `${start}–${end}`).join(', ');
}

function schedulePage(lec, planned) {
  const dates = planned.schedule.slice(1);
  const calendar = list => list.map(({ date, items, revision: reviews }) => `<section class="panel schedule-card">
    <div class="calendar-tile"><span>${formatDate(date, { month: 'short' })}</span><strong>${date.slice(-2)}</strong></div>
    <div><h2>${prettyDate(date)}</h2>
      ${reviews.map(quiz => `<p class="review">${icon('flag')} Review ${courseName(quiz.sid)} for quiz</p>`).join('')}
      ${items.length ? Object.keys(lec.subs).map(id => {
        const set = items.filter(item => item.sid === id);
        return set.length ? `<p><strong>${courseName(id)}</strong><span>Lectures ${ranges(set.map(item => item.n))}</span></p>` : '';
      }).join('') : '<p>No lectures planned</p>'}
    </div><span class="tag">${items.length} LECTURES</span>
  </section>`).join('');

  return heading('STUDY PLANNER', 'Upcoming Schedule', 'Lectures and quiz reviews scheduled around your study time.',
    button('settings', 'Study time', { glyph: 'settings' }))
    + planned.warnings.map(reason => `<div class="notice">${icon('error')}<span>${escape(reason)}</span></div>`).join('')
    + (dates.length ? calendar(dates.slice(0, 7)) : '<div class="panel empty">There are no more dates in this semester’s plan.</div>')
    + (dates.length > 7 ? `<details class="later-dates"><summary>Show all later dates ${icon('arrow_forward')}</summary>${calendar(dates.slice(7))}</details>` : '');
}

const watched = (lec, id) => Object.keys(lec.done).filter(key => key.startsWith(id + ':')).length;

function progressPage(lec, stats) {
  const ids = Object.keys(lec.subs);
  const total = ids.reduce((sum, id) => sum + lec.subs[id].n, 0);
  return heading('PLAYER RECORD', 'Hunter Progress', 'Track your rank, spend stat points, and review cleared lectures.')
    + `<div class="dashboard profile-layout">
      <div class="dashboard-main">
        <section class="panel frame attributes-panel">
          ${panelHeading('query_stats', 'Attributes', `<span class="tag active-tag">${stats.points} POINTS AVAILABLE</span>`)}
          <p class="panel-description">Each level grants three points to customize your Hunter profile.</p>
          ${ATTRIBUTES.map(attribute => `<div class="attribute-row">
            <span class="course-icon tone-violet">${icon(attribute.icon)}</span>
            <strong>${attribute.name}</strong><b>${stats.stats[attribute.key]}</b>
            <button type="button" class="point-button" data-action="allocate" data-id="${attribute.key}"
              aria-label="Increase ${attribute.name}" ${stats.points ? '' : 'disabled'}>${icon('add')}</button>
          </div>`).join('')}
        </section>
        <section class="panel frame course-progress">
          ${panelHeading('shelves', 'Lecture Progress', `<span class="tag">${number(stats.completed)} / ${number(total)} CLEARED</span>`)}
          ${ids.map(id => {
            const count = watched(lec, id);
            return `<div class="course-progress-row">${courseIcon(id)}<div><h3>${courseName(id)}</h3>
              ${meter(count, lec.subs[id].n, courseName(id) + ' progress')}
              <p>${count} / ${lec.subs[id].n} cleared</p></div>
              ${button('watched', 'Set watched', { id })}</div>`;
          }).join('')}
        </section>
      </div>
      <aside class="dashboard-side" aria-label="Hunter progression">
        ${statusPanel(stats, true)}
        ${rankPanel(stats)}
        <section class="panel frame backup-panel">
          ${panelHeading('database', 'Progress Backup')}
          <p class="panel-description">Move your Hunter profile to another browser or keep a copy of your progress.</p>
          <div>${button('backup', 'Download', { glyph: 'download' })}<label class="button quiet file-label">${icon('upload')}<span>Restore</span>
            <input type="file" id="import" accept=".json,application/json"></label></div>
        </section>
      </aside></div>`;
}

function examsPage(lec) {
  return heading('ACADEMIC PLANNER', 'Exams & Quizzes', 'Set exam dates and quiz coverage to adjust your lecture schedule.')
    + `<section class="panel frame exam-panel">
      ${panelHeading('calendar_month', 'Exam Dates')}
      <p class="panel-description">Tentative midterms ${prettyDate(MID_TERM[0])} – ${prettyDate(MID_TERM[1])}. Finals ${prettyDate(END_TERM[0])} – ${prettyDate(END_TERM[1])}.</p>
      ${Object.keys(lec.subs).map(id => `<div class="exam-row">${courseIcon(id)}<h3>${courseName(id)}</h3>
        ${[['mid', 'Midterm'], ['end', 'Final']].map(([key, label]) => `<label>${label}<input type="date" data-exam="${escape(id + ':' + key)}"
          value="${escape(lec.exam[id]?.[key] ?? '')}"></label>`).join('')}</div>`).join('')}
    </section>
    <section class="panel frame exam-panel">
      ${panelHeading('flag', 'Quizzes', button('quiz', 'Add quiz', { style: 'primary', glyph: 'add' }))}
      ${lec.quiz.length ? lec.quiz.map(quiz => `<div class="quiz-row"><div><h3>${courseName(quiz.sid)}</h3>
        <p>${prettyDate(quiz.date)} · Lectures ${quiz.from}–${quiz.to} ${escape(quiz.topics)}</p></div>
        ${button('quiz', 'Edit', { id: quiz.id })}${button('delete-quiz', 'Delete', { id: quiz.id })}</div>`).join('')
    : '<p class="panel-description">No quizzes scheduled.</p>'}
    </section>`;
}

let lastRenderedDate = '';

function render() {
  if (!profile) return;
  const activePage = page();
  const today = localDate();
  lastRenderedDate = today;
  const lec = lectures(profile);
  const stats = hunterStats(profile, lec, today);
  const active = document.activeElement;
  const restoreFocus = active?.dataset.action
    ? `[data-action="${CSS.escape(active.dataset.action)}"][data-id="${CSS.escape(active.dataset.id ?? '')}"]` : '';
  $('#nav').innerHTML = `<p class="nav-label">COMMAND CENTER</p>
    ${Object.entries(links).map(([key, entry]) => `<a href="#${encodeURIComponent(key)}" ${key === activePage ? 'aria-current="page"' : ''}>
      ${icon(entry.icon)}<span>${entry.label}</span>${key === activePage ? '<i aria-hidden="true"></i>' : ''}</a>`).join('')}`;
  $('#sidebar-profile').innerHTML = `<a class="mini-profile" href="#Progress">
    <span class="mini-rank" aria-hidden="true">${stats.rank.grade}</span><span><strong>Hunter Profile</strong><small>LV ${pad(stats.level)} · RANK ${stats.rank.grade}</small></span>
    ${icon('chevron_right')}</a>`;
  $('#breadcrumb').lastElementChild.textContent = links[activePage].label;
  $('#current-date').dateTime = today;
  $('#current-date').textContent = formatDate(today, { weekday: 'short', day: 'numeric', month: 'short' });

  const planned = activePage === 'Today' || activePage === 'Upcoming' ? planLectures(profile, today) : null;
  $('#app').innerHTML = {
    Today: () => overview(lec, stats, today, planned),
    Upcoming: () => schedulePage(lec, planned),
    Progress: () => progressPage(lec, stats),
    'Exams & quizzes': () => examsPage(lec),
  }[activePage]();
  if (restoreFocus) $('#app').querySelector(restoreFocus)?.focus({ preventScroll: true });
}

function commit({ replan = false } = {}) {
  if (replan) lectures(profile).today = null;
  render();
  save();
}

function openForm(title, fields, submit, confirmLabel = 'Save') {
  const dialog = $('#dialog');
  dialog.innerHTML = `<form><h2 id="dialog-title">${escape(title)}</h2>
    ${fields.map(({ key, label, value = '', type = 'text', min, max, options, required = false }) =>
      `<label>${escape(label)}${options ? `<select name="${key}">
        ${options.map(([id, text]) => `<option value="${escape(id)}" ${id === value ? 'selected' : ''}>${escape(text)}</option>`).join('')}
        </select>` : `<input name="${key}" type="${type}" value="${escape(value)}"
          ${min != null ? `min="${escape(min)}"` : ''} ${max != null ? `max="${escape(max)}"` : ''} ${required ? 'required' : ''}
          ${type === 'number' ? 'step="1"' : ''}>`}</label>`).join('')}
    <p class="form-error" role="alert" hidden></p>
    <div class="form-actions"><button class="button quiet" type="button" data-cancel>Cancel</button>
      <button class="button primary" type="submit">${escape(confirmLabel)}</button></div>
  </form>`;
  dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
  dialog.querySelector('form').onsubmit = event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const errorText = submit(values);
    if (!errorText) dialog.close();
    else {
      const region = dialog.querySelector('.form-error');
      region.textContent = errorText;
      region.hidden = false;
    }
  };
  dialog.showModal();
}

function settingsForm(lec) {
  openForm('Study time', [
    { key: 'hours', label: 'Hours per day', type: 'number', min: 1, max: 16, required: true, value: profile.hours },
    { key: 'mins', label: 'Minutes per lecture', type: 'number', min: 1, max: 960, required: true, value: lec.mins },
    { key: 'mid', label: 'Lectures in midterm (%)', type: 'number', min: 0, max: 100, required: true, value: lec.midPct },
    { key: 'days', label: 'Study days (0 = Sun, 6 = Sat)', required: true, value: profile.studyDays },
  ], values => {
    if (!/^[0-6]{1,7}$/.test(values.days) || new Set(values.days).size !== values.days.length) {
      return 'Enter each study day once using digits 0 through 6.';
    }
    profile.hours = Number(values.hours);
    profile.studyDays = values.days;
    lec.mins = Number(values.mins);
    lec.midPct = Number(values.mid);
    commit({ replan: true });
  });
}

function quizForm(lec, id) {
  const ids = Object.keys(lec.subs);
  if (!ids.length) return toast('No subjects are available for a quiz.');
  const quiz = lec.quiz.find(entry => entry.id === id);
  openForm(quiz ? 'Edit quiz' : 'Add quiz', [
    { key: 'sid', label: 'Subject', value: quiz?.sid ?? ids[0], options: ids.map(key => [key, course(key)?.name ?? subject(key)]) },
    { key: 'date', label: 'Quiz date', value: quiz?.date ?? '', type: 'date', required: true },
    { key: 'from', label: 'First lecture', value: quiz?.from ?? 1, type: 'number', min: 1 },
    { key: 'to', label: 'Last lecture (optional)', value: quiz?.to ?? '', type: 'number', min: 1 },
    { key: 'topics', label: 'Topics (optional)', value: quiz?.topics ?? '' },
  ], values => {
    const maximum = lec.subs[values.sid].n;
    const from = Number(values.from) || 1;
    const to = Number(values.to) || Math.min(maximum, Math.max(from, watched(lec, values.sid) + 15));
    if (to < from || to > maximum) return `Enter a lecture range from 1 to ${maximum}.`;
    const updated = { ...values, from, to, id: quiz?.id ?? uid() };
    if (quiz) Object.assign(quiz, updated);
    else lec.quiz.push(updated);
    commit({ replan: true });
  });
}

function downloadBackup() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(profile)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'study-quest-backup.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function updateLecture(lec, key, today) {
  if (lec.done[key]) {
    delete lec.done[key];
    commit();
    toast('Lecture marked as unwatched.');
    return;
  }
  const before = hunterStats(profile, lec, today);
  lec.done[key] = today;
  delete lec.part[key];
  commit();
  const after = hunterStats(profile, lec, today);
  rewardToast(before, after, LECTURE_XP, 'Lecture cleared');
}

function rewardToast(before, after, xp, label) {
  if (after.rank.grade !== before.rank.grade) toast(`Rank up! ${after.rank.grade}-Rank · ${after.rank.title}`, 'achievement');
  else if (after.level > before.level) toast(`Level up! Level ${after.level} · 3 stat points earned`, 'achievement');
  else toast(`${label} · +${xp} XP`, 'achievement');
}

function handleAction(action, id) {
  const lec = lectures(profile);
  const today = localDate();
  switch (action) {
    case 'quest': {
      const quest = $('#daily-quest');
      quest.focus({ preventScroll: true });
      quest.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
      break;
    }
    case 'lecture':
      updateLecture(lec, id, today);
      break;
    case 'partial':
      lec.part[id] = 1;
      commit();
      break;
    case 'move':
      openForm('Move this lecture', [
        { key: 'date', label: 'New study date', value: addDays(today, 1), type: 'date', min: addDays(today, 1), required: true },
      ], values => {
        lec.skip[id] = values.date;
        commit({ replan: true });
      });
      break;
    case 'claim': {
      const planned = planLectures(profile, today).schedule[0];
      const quest = questState(lec, today, planned);
      if (!quest.ready || quest.claimed) return;
      const before = hunterStats(profile, lec, today);
      const hunter = profile.hunter ??= {};
      (hunter.claims ??= {})[today] = quest.keys;
      commit();
      rewardToast(before, hunterStats(profile, lec, today), QUEST_XP, 'Daily quest cleared');
      break;
    }
    case 'allocate': {
      const stats = hunterStats(profile, lec, today);
      if (!stats.points || !ATTRIBUTES.some(attribute => attribute.key === id)) return;
      (profile.hunter ??= {}).allocations = [...stats.allocations, id];
      commit();
      break;
    }
    case 'settings':
      settingsForm(lec);
      break;
    case 'regenerate':
      commit({ replan: true });
      toast('Lecture plan updated.');
      break;
    case 'watched':
      openForm(`Set watched · ${course(id)?.name ?? subject(id)}`, [
        { key: 'count', label: 'Mark lectures 1 through', value: watched(lec, id), type: 'number', min: 0, max: lec.subs[id].n, required: true },
      ], values => {
        for (let n = 1; n <= lec.subs[id].n; n++) {
          const key = lectureKey(id, n);
          if (n <= Number(values.count)) lec.done[key] ||= 'earlier';
          else if (lec.done[key] === 'earlier') delete lec.done[key];
        }
        commit({ replan: true });
      });
      break;
    case 'quiz':
      quizForm(lec, id);
      break;
    case 'delete-quiz':
      lec.quiz = lec.quiz.filter(quiz => quiz.id !== id);
      commit({ replan: true });
      break;
    case 'backup':
      downloadBackup();
      break;
    case 'retry':
      void retry();
      break;
    case 'reload':
      openForm('Load the saved Hunter profile?', [], () => { void initialize(true); }, 'Load saved profile');
      break;
  }
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (button && profile) handleAction(button.dataset.action, button.dataset.id);
});

document.addEventListener('change', async event => {
  if (!profile) return;
  const target = event.target;
  if (target.dataset.exam) {
    const [id, period] = target.dataset.exam.split(':');
    ((lectures(profile).exam[id]) ??= {})[period] = target.value;
    commit({ replan: true });
  }
  if (target.id !== 'import' || !target.files[0]) return;

  try {
    const file = target.files[0];
    target.value = '';
    if (file.size > 1024 * 1024 - 100) throw new Error('Backup too large');
    const imported = JSON.parse(await file.text());
    if (!validProfile(imported)) throw new Error('Invalid backup');
    openForm('Replace current progress with this backup?', [], () => {
      profile = imported;
      commit();
      toast('Hunter profile restored.');
    }, 'Restore backup');
  } catch {
    toast('Choose a valid Study Quest backup under 1 MB.');
  }
});

window.addEventListener('hashchange', () => {
  render();
  window.scrollTo(0, 0);
});
$('.skip-link').addEventListener('click', event => {
  event.preventDefault();
  $('#app').focus();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && profile && localDate() !== lastRenderedDate) render();
});
render();
void initialize();
