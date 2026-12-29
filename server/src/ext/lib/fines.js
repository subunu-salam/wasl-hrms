// "Fine meter": what late renewals and unfilled Emirati roles could cost, and what each action saves. Pure functions.
// Estimates only: amounts come from the rule pack, are marked pending legal review, and never feed payroll.
const DAY = 864e5;
const DOC = { emirates_id: 'Emirates ID', residence_visa: 'Residence visa' };

/** Fine built up `daysLate` days after expiry. */
export function lateFine(rule, daysLate) {
  if (!rule) return 0;
  const f = Math.max(0, daysLate - rule.graceDays) * rule.perDayFils;
  return rule.maxFils == null ? f : Math.min(rule.maxFils, f);
}

export function fineMeter({ docs = [], emiratisation = [], lateFines = {}, horizonDays = 90, now = new Date() }) {
  const t = +new Date(now); const items = [];
  for (const d of docs) {
    const rule = lateFines[d.docType]; if (!rule) continue;
    const late = Math.floor((t - +new Date(d.expiryDate)) / DAY);
    const nowFils = lateFine(rule, late), laterFils = lateFine(rule, late + horizonDays);
    if (!laterFils) continue;
    const started = ['open', 'in_progress', 'done'].includes(d.renewalCase?.status);
    items.push({ kind: 'document', id: d._id, who: d.holder, what: DOC[d.docType], daysLeft: -late, startsInDays: Math.max(0, rule.graceDays - late), nowFils, laterFils, action: started ? 'Renewal started' : 'Start renewal', started, go: 'docs' });
  }
  for (const a of emiratisation) {
    if (!a.applicable) continue;
    const month = a.contributionPerRoleFils || 0;
    if (a.gap > 0) items.push({ kind: 'emiratisation', who: a.establishment?.name, what: `${a.gap} Emirati role${a.gap > 1 ? 's' : ''} to fill`, startsInDays: 0, nowFils: a.gap * month, monthlyFils: a.gap * month, laterFils: Math.round((a.gap * month * horizonDays) / 30), action: 'Compare hiring with paying', go: 'emi' });
    // a leaver's role is protected for a while; after that it counts as unfilled
    const protectedSlots = Math.max(0, (a.rawGap || 0) - a.gap);
    for (const g of (a.inGrace || []).slice(0, protectedSlots)) {
      const startsInDays = Math.max(0, Math.ceil((+new Date(g.graceUntil) - t) / DAY)); if (startsInDays >= horizonDays) continue;
      items.push({ kind: 'emiratisation', who: a.establishment?.name, what: `Replace ${g.name}`, startsInDays, nowFils: 0, monthlyFils: month, laterFils: Math.round((month * (horizonDays - startsInDays)) / 30), action: 'Hire a UAE national', go: 'emi' });
    }
  }
  items.sort((a, b) => b.nowFils - a.nowFils || a.startsInDays - b.startsInDays || b.laterFils - a.laterFils);
  const sum = (k, f = () => true) => items.filter(f).reduce((s, x) => s + x[k], 0);
  return { horizonDays, nowFils: sum('nowFils'), laterFils: sum('laterFils'), coveredFils: sum('laterFils', (x) => x.started), items };
}
