// Pure rules for training, timesheets, trips, approvals, the helpdesk, joining, growth and pay review. No database, so every rule is unit tested.
export const DAY = 864e5;
export const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
export const mondayOf = (d) => addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));
export function addMonths(date, n) { const d = new Date(date); const day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); return d; }

// ---------------- Training
/** answers[i] = index of the chosen option. A course without questions is passed by confirming it was read. */
export function markQuiz(quiz, answers, passPct = 80) {
  if (!quiz?.length) return { score: 100, passed: true, wrong: [] };
  const wrong = quiz.map((q, i) => (Number(answers?.[i]) === q.answer && answers?.[i] !== null && answers?.[i] !== '' ? -1 : i)).filter((i) => i >= 0);
  const score = Math.round(((quiz.length - wrong.length) / quiz.length) * 100);
  return { score, passed: score >= passPct, wrong };
}
/** todo | done | soon (renew within 30 days) | expired */
export function courseState(record, now = new Date()) {
  if (!record?.passedAt) return 'todo'; if (!record.expiresAt) return 'done';
  const left = +new Date(record.expiresAt) - +now; return left <= 0 ? 'expired' : left <= 30 * DAY ? 'soon' : 'done';
}

// ---------------- Timesheets
/** Problems that stop a week from being sent; empty = fine. */
export function weekProblems(weekStart, lines) {
  const out = []; const perDay = {};
  for (const l of lines) { const n = daysBetween(weekStart, l.date); if (n < 0 || n > 6) out.push(`${l.date} is not in this week.`); perDay[l.date] = (perDay[l.date] || 0) + l.minutes; }
  for (const [d, m] of Object.entries(perDay)) if (m > 24 * 60) out.push(`${d} has more than 24 hours.`);
  if (!lines.some((l) => l.minutes > 0)) out.push('Add some hours first.');
  return out;
}
export const MONTH_HOURS = 208; // 48-hour week x 52 / 12
/** Hours, labour cost and billable value per project. hourly = Map(employeeId → fils an hour), left out for people who may not see pay. */
export function projectTotals(projects, sheets, hourly) {
  return projects.map((p) => {
    let minutes = 0, cost = 0; const people = new Set();
    for (const s of sheets) for (const l of s.lines) if (String(l.projectId) === String(p._id)) { minutes += l.minutes; people.add(String(s.employeeId?._id || s.employeeId)); if (hourly) cost += (l.minutes / 60) * (hourly.get(String(s.employeeId?._id || s.employeeId)) || 0); }
    return { projectId: String(p._id), minutes, people: people.size, ...(hourly ? { costFils: Math.round(cost), valueFils: p.billable ? Math.round((minutes / 60) * (p.rateFils || 0)) : 0 } : {}), usedPct: p.budgetHours ? Math.round((minutes / 60 / p.budgetHours) * 100) : null };
  });
}

// ---------------- Approvals
export const activeStandIn = (s, today) => !s.endedAt && s.startDate <= today && s.endDate >= today;
/** Does this yes finish the request, or does HR still have to agree? */
export const needsHr = (limit, amount, isHr, already) => limit != null && limit !== '' && amount > limit && !isHr && !already;
/** The first reminder after `every` days of waiting, then again every `every` days. */
export const reminderNo = (createdAt, every, now = new Date()) => (every > 0 ? Math.floor((+now - +new Date(createdAt)) / DAY / every) : 0);

// ---------------- Helpdesk
const words = (s) => String(s || '').toLowerCase().normalize('NFKC').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !STOP.has(w));
const STOP = new Set(['the', 'and', 'for', 'how', 'what', 'when', 'where', 'can', 'does', 'did', 'are', 'was', 'you', 'your', 'with', 'from', 'have', 'has', 'get', 'got', 'many', 'much', 'who', 'why', 'will', 'this', 'that', 'my', 'need', 'want', 'about', 'much']);
const stem = (w) => w.replace(/(ies)$/, 'y').replace(/(ing|ed|es|e|s)$/, '');
/** Best matching answers for a question, strongest first. score 0..1 = share of the asked words found. */
export function searchHelp(q, articles) {
  const ask = [...new Set(words(q).map(stem))]; if (!ask.length) return [];
  return articles.map((a) => { const title = new Set(words(`${a.question} ${a.questionAr || ''}`).map(stem)); const text = new Set(words(`${a.answer} ${a.answerAr || ''}`).map(stem)); const n = ask.reduce((t, w) => t + (title.has(w) ? 1 : text.has(w) ? 0.4 : 0), 0); return { ...a, score: n / ask.length }; }).filter((a) => a.score >= 0.3).sort((x, y) => y.score - x.score).slice(0, 6);
}
/** Skips the UAE weekend, so "2 days" asked on Friday is due on Tuesday. */
export function dueIn(days, from = new Date()) { const d = new Date(from); let n = days; while (n > 0) { d.setUTCDate(d.getUTCDate() + 1); if (![0, 6].includes(d.getUTCDay())) n--; } return d; }

// ---------------- Joining
export const JOINING = [ // key, name, who does it, days from the first day, page that does it
  ['offer', 'Offer signed', 'hr', -14, 'offers'], ['files', 'Passport, photo and certificates received', 'new', -7], ['visa', 'Work permit and visa started', 'hr', -14, 'cases'], ['login', 'App login created', 'hr', -5, 'emp'],
  ['kit', 'Laptop, phone or tools ready', 'it', -2, 'gear'], ['desk', 'Desk, uniform and access card ready', 'it', -1], ['team', 'Team told, first week planned', 'manager', -3], ['buddy', 'Buddy chosen', 'manager', -3],
  ['bank', 'Bank account added', 'hr', 3, 'emp'], ['policies', 'Company policies read', 'new', 5], ['tour', 'Shown around on day one', 'manager', 0], ['week', 'First-week chat done', 'manager', 7],
];

// ---------------- Growth and pay review
const BOX = [['Talk about fit', 'Needs support', 'Not in the right role yet'], ['Steady worker', 'Core of the team', 'Growing fast'], ['Trusted expert', 'Strong performer', 'Future leader']];
export const boxName = (performance, potential) => BOX[performance - 1]?.[potential - 1] || '';
export const monthly = (c = {}) => (c.basicFils || 0) + (c.housingFils || 0) + (c.transportFils || 0) + (c.allowances || []).reduce((a, x) => a + (x.amountFils || 0), 0);
const roundAed = (f) => Math.round(f / 100) * 100;
/** Raise basic, housing and transport by the same share, to the nearest dirham. Other allowances stay as they are. */
export function raise(c, pct) { const k = 1 + pct / 100; return { basicFils: roundAed((c.basicFils || 0) * k), housingFils: roundAed((c.housingFils || 0) * k), transportFils: roundAed((c.transportFils || 0) * k) }; }
export const raiseTotal = (c, pct) => monthly({ ...raise(c, pct), allowances: c.allowances });

// ---------------- Birthdays and anniversaries
/** Who celebrates on `day` (YYYY-MM-DD). 29 February is kept on 28 February in other years. The birth year is never returned. */
export function celebrations(people, day, prefs = new Map()) {
  const year = Number(day.slice(0, 4)), md = day.slice(5); const leap = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1; const same = (d) => { const x = new Date(d).toISOString().slice(5, 10); return x === md || (!leap && x === '02-29' && md === '02-28'); }; const out = [];
  for (const p of people) {
    const hide = prefs.get(String(p._id)) || {};
    if (p.dateOfBirth && !hide.hideBirthday && same(p.dateOfBirth)) out.push({ kind: 'birthday', employeeId: String(p._id), name: p.fullName, department: p.department });
    const years = p.joinDate ? year - new Date(p.joinDate).getUTCFullYear() : 0;
    if (years > 0 && !hide.hideAnniversary && same(p.joinDate)) out.push({ kind: 'anniversary', years, employeeId: String(p._id), name: p.fullName, department: p.department });
  }
  return out;
}

// ---------------- Hiring
const x = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
/** Open jobs in the simple XML layout that job sites read from a link. */
export function jobsXml(company, jobs, link) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<source>\n  <publisher>${x(company)}</publisher>\n${jobs.map((j) => `  <job>\n    <title>${x(j.title)}</title>\n    <date>${new Date(j.publishedAt || Date.now()).toUTCString()}</date>\n    <referencenumber>${x(j._id)}</referencenumber>\n    <url>${x(link(j))}</url>\n    <company>${x(company)}</company>\n    <city>${x(j.location || 'Dubai')}</city>\n    <country>AE</country>\n    <category>${x(j.department || '')}</category>\n    <jobtype>${x(j.employmentType || 'full-time')}</jobtype>\n    <description>${x([j.description, ...(j.requirements || []).map((r) => `- ${r}`)].filter(Boolean).join('\n'))}</description>\n  </job>`).join('\n')}\n</source>\n`;
}
const ics = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1'); const stamp = (d) => new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, '');
const fold = (l) => { const out = []; let cur = ''; for (const ch of l) { if (Buffer.byteLength(cur + ch) > 73) { out.push(cur); cur = ' '; } cur += ch; } out.push(cur); return out.join('\r\n'); };
/** A calendar invite (.ics) that Google, Outlook and Apple calendars open. */
export function invite({ uid, title, start, minutes = 45, place = '', notes = '', organizer }) {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Wasl HRMS//EN', 'METHOD:PUBLISH', 'BEGIN:VEVENT', `UID:${uid}@wasl`, `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(+new Date(start) + minutes * 60000)}`, `SUMMARY:${ics(title)}`, place && `LOCATION:${ics(place)}`, notes && `DESCRIPTION:${ics(notes)}`, organizer && `ORGANIZER;CN=${ics(organizer.name).replace(/"/g, '')}:mailto:${organizer.email}`, 'BEGIN:VALARM', 'TRIGGER:-PT30M', 'ACTION:DISPLAY', 'DESCRIPTION:Reminder', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].filter((l) => l !== false && l !== undefined).filter((l, i, a) => l !== '' || i === a.length - 1).map(fold).join('\r\n');
}
