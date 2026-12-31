// The yearly report: one year of the company in numbers. The counting is done here, on plain lists, so it can be tested without a database.
const ymd = (d) => new Date(d).toISOString().slice(0, 10);
const DAY = 864e5;
const PAID = ['approved', 'exported', 'paid'];
export const PAID_RUNS = PAID;
const round1 = (x) => Math.round(x * 10) / 10;
const top = (list, key, n) => { const c = {}; for (const x of list) { const k = key(x) || 'Other'; c[k] = (c[k] || 0) + 1; } return Object.entries(c).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([name, count]) => ({ name, n: count })); };

/** Did this person work here on that day? Someone marked as left without a date counts as gone. */
export const hereOn = (e, day) => ymd(e.joinDate) <= day && (e.status !== 'exited' || (!!e.exitDate && ymd(e.exitDate) >= day));

/** The part of the year the report covers: the whole year, or up to today for the current one. */
export function yearSpan(year, today) { const from = `${year}-01-01`, end = `${year}-12-31`; return { from, to: end < today ? end : today, whole: end <= today }; }
/** What to compare with: the whole year before or, while the year is still running, the same months and days of it. */
export function spanBefore(span) { const y = Number(span.from.slice(0, 4)) - 1; const md = span.to.slice(5); return { from: `${y}-01-01`, to: `${y}-${md === '02-29' ? '02-28' : md}`, whole: span.whole }; }

/** Leave days that fall inside the span. Leave across New Year is split by its share of calendar days. */
export function leaveDaysIn(l, from, to) {
  const s = ymd(l.startDate), e = ymd(l.endDate); if (e < from || s > to) return 0; if (s >= from && e <= to) return l.days;
  const len = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY) + 1; const inside = len(s < from ? from : s, e > to ? to : e); return round1((l.days * inside) / len(s, e));
}

export function peopleFigures(emps, { from, to }) {
  const before = new Date(Date.parse(from) - DAY).toISOString().slice(0, 10); const start = emps.filter((e) => hereOn(e, before)); const end = emps.filter((e) => hereOn(e, to));
  const joined = emps.filter((e) => ymd(e.joinDate) >= from && ymd(e.joinDate) <= to), left = emps.filter((e) => e.status === 'exited' && e.exitDate && ymd(e.exitDate) >= from && ymd(e.exitDate) <= to); const avg = (start.length + end.length) / 2;
  const months = Array.from({ length: Number(to.slice(5, 7)) }, (_, i) => { const m = `${from.slice(0, 4)}-${String(i + 1).padStart(2, '0')}`; const last = new Date(Date.UTC(Number(from.slice(0, 4)), i + 1, 0)).toISOString().slice(0, 10); return { month: m, n: emps.filter((e) => hereOn(e, last > to ? to : last)).length }; });
  return { start: start.length, end: end.length, joined: joined.length, left: left.length, leftPct: avg ? round1((left.length / avg) * 100) : 0, nationals: end.filter((e) => e.isUaeNational).length, years: end.length ? round1(end.reduce((a, e) => a + (Date.parse(to) - +new Date(e.joinDate)) / (365.25 * DAY), 0) / end.length) : 0, teams: top(end, (e) => e.department, 12), nationalities: top(end, (e) => (e.isUaeNational ? 'UAE' : e.nationality), 8), months };
}
/** `totals` = also count old payrolls that were brought in as one total without a line per person (whole company only). */
export function payFigures(runs, ids, { totals = false } = {}) {
  const months = {}; const t = { netFils: 0, fixedFils: 0, variableFils: 0, deductionsFils: 0 }; let slips = 0; const plain = new Set();
  if (totals) for (const run of runs.filter((r) => PAID.includes(r.status) && !r.lines?.length && r.totals?.netFils)) { t.netFils += run.totals.netFils; months[run.period] = (months[run.period] || 0) + run.totals.netFils; plain.add(run.period); }
  for (const run of runs.filter((r) => PAID.includes(r.status))) for (const l of run.lines || []) { if (ids && !ids.has(String(l.employeeId))) continue; for (const k of Object.keys(t)) t[k] += l[k] || 0; months[run.period] = (months[run.period] || 0) + (l.netFils || 0); if ((run.type || 'regular') === 'regular') slips++; }
  return { ...t, slips, averageFils: slips ? Math.round(runs.filter((r) => PAID.includes(r.status) && (r.type || 'regular') === 'regular').reduce((a, r) => a + (r.lines || []).filter((l) => !ids || ids.has(String(l.employeeId))).reduce((x, l) => x + (l.netFils || 0), 0), 0) / slips) : 0, months: Object.entries(months).sort().map(([month, netFils]) => ({ month, netFils })), totalsOnly: plain.size };
}
export function timeFigures(records) {
  const days = new Map(); let minutes = 0, over = 0; // several sessions on one day are one day
  for (const a of records) { minutes += a.minutesWorked || 0; over += a.overtimeMinutes || 0; if (!a.clockIn?.at && !['present', 'late'].includes(a.status)) continue; const k = `${a.employeeId}:${a.date}`; days.set(k, (days.get(k) || false) || (a.lateMinutes || 0) > 0); }
  const late = [...days.values()].filter(Boolean).length; return { days: days.size, late, onTimePct: days.size ? Math.round(((days.size - late) / days.size) * 100) : null, hours: Math.round(minutes / 60), overtimeHours: Math.round(over / 60) };
}
/** Last year may be from before Wasl. Where nothing at all was recorded, say so instead of showing zeros. */
export function withoutBlanks(f) {
  const time = f.time.days ? f.time : { days: null, late: null, onTimePct: null, hours: null, overtimeHours: null }; const leave = f.leave.total || f.time.days ? f.leave : { total: null, types: [], sickPerPerson: null };
  const more = Object.values(f.more).some(Boolean) ? f.more : Object.fromEntries(Object.keys(f.more).map((k) => [k, null])); return { ...f, pay: f.pay?.months.length ? f.pay : null, time, leave, more };
}
export function leaveFigures(list, { from, to }, headcount) {
  const by = {}; for (const l of list) { const d = leaveDaysIn(l, from, to); if (d) by[l.type] = round1((by[l.type] || 0) + d); }
  return { total: round1(Object.values(by).reduce((a, b) => a + b, 0)), types: Object.entries(by).sort((a, b) => b[1] - a[1]).map(([type, days]) => ({ type, days })), sickPerPerson: headcount ? round1((by.sick || 0) / headcount) : 0 };
}
export const AED = (f) => (Math.round(f) / 100).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const LEAVE = { annual: 'Annual leave', sick: 'Sick leave', maternity: 'Maternity leave', parental: 'Parental leave', hajj: 'Hajj leave', unpaid: 'Unpaid leave', other: 'Other leave' };
export const leaveName = (t) => LEAVE[t] || t;
/** The same numbers as rows, used by the PDF and the spreadsheet so all three always agree. `last` is the year before (or null). */
export function yearlyRows(r) {
  const l = r.last; const v = (x) => (x == null || x === false ? '' : x); const out = [];
  out.push({ title: 'People', ar: 'الموظفون', rows: [['At the start of the year', r.people.start, l?.people.start], [r.span.whole ? 'At the end of the year' : 'Today', r.people.end, l?.people.end], ['Joined', r.people.joined, l?.people.joined], ['Left', r.people.left, l?.people.left], ['Left, % of the average team', `${r.people.leftPct}%`, l && `${l.people.leftPct}%`], ['UAE nationals', r.people.nationals, l?.people.nationals], ['Average years with us', r.people.years, l?.people.years]] });
  out.push({ title: 'People by team', ar: 'الموظفون حسب الفريق', rows: r.people.teams.map((t) => [t.name, t.n]) });
  if (r.pay) out.push({ title: 'Pay (AED)', ar: 'الرواتب (درهم)', rows: [['Paid to staff', AED(r.pay.netFils), l?.pay && AED(l.pay.netFils)], ['Fixed pay', AED(r.pay.fixedFils), l?.pay && AED(l.pay.fixedFils)], ['Overtime and commission', AED(r.pay.variableFils), l?.pay && AED(l.pay.variableFils)], ['Deductions', AED(r.pay.deductionsFils), l?.pay && AED(l.pay.deductionsFils)], ['Average per person a month', AED(r.pay.averageFils), l?.pay && AED(l.pay.averageFils)]] }, { title: 'Paid each month (AED)', ar: 'المدفوع كل شهر (درهم)', rows: r.pay.months.map((m) => [m.month, AED(m.netFils)]) });
  out.push({ title: 'Attendance', ar: 'الحضور', rows: [['Working days recorded', r.time.days, l?.time.days], ['On time', r.time.onTimePct == null ? '–' : `${r.time.onTimePct}%`, l && l.time.onTimePct != null ? `${l.time.onTimePct}%` : undefined], ['Hours worked', r.time.hours, l?.time.hours], ['Overtime hours', r.time.overtimeHours, l?.time.overtimeHours]] });
  out.push({ title: 'Leave (days)', ar: 'الإجازات (أيام)', rows: [...r.leave.types.map((t) => [leaveName(t.type), t.days, l?.leave.types.find((x) => x.type === t.type)?.days ?? (l && l.leave.total != null ? 0 : undefined)]), ['Sick days per person', r.leave.sickPerPerson, l?.leave.sickPerPerson]] });
  out.push({ title: 'Hiring, training and help', ar: 'التوظيف والتدريب والمساعدة', rows: [r.more.applicants != null && ['Applicants', r.more.applicants, l?.more.applicants], r.more.offers != null && ['Offers signed', r.more.offers, l?.more.offers], ['Trainings passed', r.more.trainings, l?.more.trainings], ['Forms signed', r.more.signed, l?.more.signed], ['Questions solved', `${r.more.solved} of ${r.more.questions}`, l && l.more.questions != null && `${l.more.solved} of ${l.more.questions}`], ['Thank-yous sent', r.more.thanks, l?.more.thanks]].filter(Boolean) });
  return out.filter((s) => s.rows.length).map((s) => ({ ...s, rows: s.rows.map(([k, a, b]) => [k, v(a), v(b)]) }));
}
