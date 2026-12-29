// "Switch day": bring staff over from another HR system. Pure functions.
// 1) guess which column is which, 2) clean dates and amounts, 3) reuse the strict CSV validation,
// 4) recalculate last month's pay in Wasl and compare it with the old system, to the fils.
import { parseCsv, validateImport, TEMPLATE_COLUMNS } from '../../lib/importer.js';
import { calculateLine } from '../../lib/payroll.js';
import { toFils } from '../../lib/money.js';

// field → [label shown to HR, words other systems use for it]
export const FIELDS = {
  employee_no: ['Employee number', ['employee id', 'employee no', 'employee number', 'employee code', 'emp id', 'emp no', 'emp code', 'staff id', 'staff no', 'personnel no', 'id']],
  full_name: ['Full name', ['full name', 'employee name', 'name', 'display name', 'staff name']],
  first_name: ['First name', ['first name', 'given name', 'forename']],
  last_name: ['Last name', ['last name', 'surname', 'family name']],
  full_name_ar: ['Name in Arabic', ['name in arabic', 'arabic name', 'full name ar', 'full name arabic']],
  email: ['Work email', ['email', 'email address', 'email id', 'work email', 'official email']],
  phone: ['Mobile', ['mobile', 'mobile number', 'mobile no', 'phone', 'phone number', 'work phone', 'contact number']],
  nationality: ['Nationality', ['nationality', 'citizenship', 'country of citizenship']],
  uae_national: ['UAE national (yes/no)', ['uae national', 'emirati', 'is emirati', 'local']],
  job_title: ['Job title', ['designation', 'job title', 'title', 'position', 'role', 'job position']],
  department: ['Department', ['department', 'dept', 'team', 'division', 'business unit']],
  manager_no: ['Manager’s employee number', ['reporting to', 'reporting manager', 'manager id', 'manager employee id', 'reports to', 'line manager', 'supervisor id', 'reporting manager id']],
  join_date: ['Joining date', ['date of joining', 'joining date', 'join date', 'doj', 'hire date', 'start date', 'date of hire']],
  contract_type: ['Contract type', ['employment type', 'contract type', 'employee type', 'employment status']],
  mohre_skill_level: ['MOHRE skill level', ['mohre skill level', 'skill level']],
  basic: ['Basic salary', ['basic', 'basic salary', 'basic pay', 'basic wage']],
  housing: ['Housing allowance', ['housing', 'housing allowance', 'hra', 'house rent allowance', 'accommodation', 'accommodation allowance']],
  transport: ['Transport allowance', ['transport', 'transport allowance', 'transportation', 'transportation allowance', 'conveyance', 'conveyance allowance', 'travel allowance']],
  other_allowance: ['Other allowances', ['other allowance', 'other allowances', 'special allowance', 'food allowance', 'mobile allowance', 'fixed allowance']],
  overtime: ['Overtime paid last month', ['overtime', 'overtime amount', 'overtime pay', 'ot', 'ot amount']],
  commission: ['Commission or bonus last month', ['commission', 'bonus', 'incentive', 'variable pay']],
  reimbursement: ['Expenses paid back last month', ['reimbursement', 'reimbursements', 'expense reimbursement', 'expenses', 'claims']],
  loan_deduction: ['Loan deduction last month', ['loan', 'loan deduction', 'loan emi', 'advance', 'advance deduction', 'loan recovery', 'salary advance']],
  fine_deduction: ['Other deduction last month', ['fine', 'fines', 'penalty', 'other deduction', 'other deductions']],
  unpaid_days: ['Unpaid days last month', ['lop', 'lop days', 'loss of pay', 'loss of pay days', 'unpaid days', 'unpaid leave days', 'unpaid leave', 'absent days']],
  net_pay: ['Net pay last month', ['net pay', 'net salary', 'net', 'net amount', 'take home', 'net payable', 'net wages']],
  iban: ['IBAN', ['iban', 'iban number', 'bank iban', 'account number iban']],
  bank_routing_code: ['Bank routing code', ['routing code', 'bank routing code', 'agent id', 'bank code']],
  labour_card_no: ['Labour card number', ['labour card', 'labour card no', 'labour card number', 'labor card number', 'work permit number', 'mol id', 'person code']],
  pension_registered: ['Pension registered (yes/no)', ['pension', 'pension registered', 'gpssa', 'gpssa registered']],
};
export const REQUIRED = ['employee_no', 'full_name', 'join_date', 'basic'];
const PAY = ['basic', 'housing', 'transport', 'other_allowance', 'overtime', 'commission', 'reimbursement', 'loan_deduction', 'fine_deduction', 'net_pay'];
const norm = (s) => String(s || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/\b(aed|dhs)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

/** Best column for each field. Exact names first, then whole-phrase matches; a column is used once. */
export function suggestMapping(headers) {
  const h = headers.map(norm); const used = new Set(); const map = {};
  const take = (field, i) => { map[field] = i; used.add(i); };
  for (const [f, [, words]] of Object.entries(FIELDS)) { const names = [norm(f.replace(/_/g, ' ')), ...words]; for (const w of names) { const i = h.findIndex((x, k) => x === w && !used.has(k)); if (i >= 0) { take(f, i); break; } } }
  for (const [f, [, words]] of Object.entries(FIELDS)) {
    if (f in map) continue;
    const long = words.filter((w) => w.length > 4).sort((a, b) => b.length - a.length);
    for (const w of long) { const i = h.findIndex((x, k) => !used.has(k) && ` ${x} `.includes(` ${w} `)); if (i >= 0) { take(f, i); break; } }
  }
  return map;
}

const MONTH = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const iso = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : ''; };
/** Accepts 2024-03-01, 01-Mar-2024, 1 March 2024, 01/03/2024 (day first) and Excel day numbers. Returns '' when unsure. */
export function cleanDate(v) {
  const s = String(v ?? '').trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return iso(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})[\s\-/.]+([A-Za-z]{3})[a-z]*[\s\-/.,]+(\d{4})$/)) && MONTH[m[2].toLowerCase()]) return iso(+m[3], MONTH[m[2].toLowerCase()], +m[1]);
  if ((m = s.match(/^([A-Za-z]{3})[a-z]*\s+(\d{1,2}),?\s+(\d{4})$/)) && MONTH[m[1].toLowerCase()]) return iso(+m[3], MONTH[m[1].toLowerCase()], +m[2]);
  if ((m = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/))) return +m[2] > 12 ? iso(+m[3], +m[1], +m[2]) : iso(+m[3], +m[2], +m[1]);
  if (/^\d{5}(\.\d+)?$/.test(s) && +s > 20000 && +s < 60000) return new Date(Date.UTC(1899, 11, 30) + Math.floor(+s) * 864e5).toISOString().slice(0, 10);
  return '';
}
export const cleanMoney = (v) => { const s = String(v ?? '').replace(/aed|dhs|د\.إ/gi, '').replace(/[,\s]/g, ''); return /^\(.*\)$/.test(s) ? s.slice(1, -1) : s.replace(/^-(?=\d)/, ''); };
const TYPES = [[/part/i, 'part-time'], [/temp|contract/i, 'temporary'], [/flex/i, 'flexible']];
const csvCell = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const safeFils = (v) => { try { return v ? toFils(v) : 0; } catch { return 0; } };

/** Same day-rate question every payroll move hits: does the old system divide the month by its calendar days? */
export function compareRow(emp, x, { jurisdiction, period, onDate }) {
  const inputs = { overtimeFils: x.overtime, commissionFils: x.commission, expenseReimbursementFils: x.reimbursement, loanInstallmentFils: x.loan_deduction, fineFils: x.fine_deduction, unpaidLeaveDays: x.unpaid_days };
  const line = calculateLine(emp, inputs, { jurisdiction, onDate });
  const diffFils = line.netFils - x.net_pay; let reason = '';
  if (diffFils) {
    const days = period ? new Date(Date.UTC(+period.slice(0, 4), +period.slice(5, 7), 0)).getUTCDate() : 0;
    if (x.unpaid_days && days && days !== 30 && calculateLine(emp, inputs, { jurisdiction, onDate, periodDays: days }).netFils === x.net_pay) reason = `The old system divides the month by ${days} days for unpaid leave. Wasl uses 30.`;
    else reason = diffFils < 0 ? 'The old system paid more. Look for an allowance or extra pay that is not matched yet.' : 'The old system paid less. Look for a deduction that is not matched yet.';
  }
  return { waslFils: line.netFils, oldFils: x.net_pay, diffFils, reason };
}

/** Full dry run. `mapping` is { field: columnIndex }. Never writes anything. */
export function planSwitch(csv, { mapping, existingEmployeeNos = [], existingLabourCards = [], jurisdiction = 'UAE-MAINLAND', period } = {}) {
  const rows = parseCsv(csv); const headers = (rows[0] || []).map((h) => h.trim());
  const suggested = suggestMapping(headers); const map = mapping || suggested;
  const need = REQUIRED.filter((f) => !(f in map) && !(f === 'full_name' && 'first_name' in map));
  const base = { headers, mapping: map, missing: need, sample: rows.slice(1, 4), rowCount: Math.max(0, rows.length - 1) };
  if (need.length || rows.length < 2) return { ...base, ready: [], problems: rows.length < 2 ? [{ row: 0, field: 'file', msg: 'The file has no rows.' }] : [], parity: null };
  const get = (r, f) => (f in map ? String(r[map[f]] ?? '').trim() : '');
  const extra = []; const problems = [];
  const canon = rows.slice(1).map((r, i) => {
    const v = Object.fromEntries(TEMPLATE_COLUMNS.map((c) => [c, get(r, c)]));
    if (!v.full_name) v.full_name = [get(r, 'first_name'), get(r, 'last_name')].filter(Boolean).join(' ');
    const raw = v.join_date; v.join_date = cleanDate(raw);
    if (raw && !v.join_date) problems.push({ row: i + 2, field: 'join_date', msg: `“${raw}” is not a date Wasl can read`, name: v.full_name });
    for (const k of ['basic', 'housing', 'transport']) v[k] = cleanMoney(v[k]);
    v.iban = v.iban.replace(/\s/g, '').toUpperCase(); v.labour_card_no = v.labour_card_no.replace(/\D/g, '');
    if (!v.uae_national && /^(uae|emirati|united arab emirates)$/i.test(v.nationality)) v.uae_national = 'yes';
    if (v.contract_type) v.contract_type = (TYPES.find(([re]) => re.test(v.contract_type)) || [, 'full-time'])[1];
    extra.push({ manager_no: get(r, 'manager_no'), net: get(r, 'net_pay'), ...Object.fromEntries(PAY.slice(3).map((k) => [k, safeFils(cleanMoney(get(r, k)))])), unpaid_days: Number(get(r, 'unpaid_days')) || 0 });
    return v;
  });
  const text = [TEMPLATE_COLUMNS.join(','), ...canon.map((v) => TEMPLATE_COLUMNS.map((c) => csvCell(v[c])).join(','))].join('\n');
  const res = validateImport(text, { existingEmployeeNos, existingLabourCards });
  for (const e of res.errors) if (!problems.some((p) => p.row === e.row && p.field === e.field)) problems.push({ ...e, name: canon[e.row - 2]?.full_name });
  const onDate = period ? `${period}-01` : undefined;
  const ready = res.valid.map(({ row, data }) => {
    const x = extra[row - 2];
    if (x.other_allowance) data.compensation.allowances = [{ code: 'OTHER', label: 'Other allowance', amountFils: x.other_allowance }];
    const pay = 'net_pay' in map && x.net !== '' ? compareRow(data, x, { jurisdiction, period, onDate }) : null;
    return { row, data, managerNo: x.manager_no || undefined, pay };
  });
  const cmp = ready.filter((r) => r.pay);
  const parity = 'net_pay' in map ? { compared: cmp.length, equal: cmp.filter((r) => !r.pay.diffFils).length, oldTotalFils: cmp.reduce((a, r) => a + r.pay.oldFils, 0), waslTotalFils: cmp.reduce((a, r) => a + r.pay.waslFils, 0) } : null;
  return { ...base, ready, problems: problems.map((p) => (p.field === 'join_date' ? { ...p, msg: 'There is no joining date, or Wasl can’t read it.' } : p)).sort((a, b) => a.row - b.row), parity };
}
