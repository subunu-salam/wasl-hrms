// "Every dirham explained": turns one payslip line into plain sentences, and says what changed since last month.
// Pure and deterministic. The parts always add up to the net pay exactly; if the breakdown is not known for a month,
// the amount is shown as one honest total instead of being guessed.
export const LANGS = ['en', 'ar', 'hi', 'ur', 'ml', 'tl'];
const sumAllow = (c) => (c?.allowances || []).reduce((a, x) => a + (x.amountFils || 0), 0);

/** Signed parts of a payroll line: earnings positive, deductions negative. sum(parts) === line.netFils */
export function partsOf(line, input, comp) {
  const parts = []; const add = (key, fils, extra) => { if (fils) parts.push({ key, fils, ...extra }); };
  const variable = line.variableFils || 0; const deductions = line.deductionsFils || 0;
  const fixed = line.grossFils - variable;
  const c = comp && { basic: comp.basicFils || 0, housing: comp.housingFils || 0, transport: comp.transportFils || 0, allowances: sumAllow(comp) };
  if (c && c.basic + c.housing + c.transport + c.allowances === fixed) for (const k of ['basic', 'housing', 'transport', 'allowances']) add(k, c[k]);
  else add('salary', fixed);
  if (input) {
    add('overtime', input.overtimeFils); add('commission', input.commissionFils); add('refund', input.expenseReimbursementFils);
    add('extras', variable - (input.overtimeFils || 0) - (input.commissionFils || 0) - (input.expenseReimbursementFils || 0));
    add('loan', -(input.loanInstallmentFils || 0)); add('fine', -(input.fineFils || 0));
    const rest = deductions - (input.loanInstallmentFils || 0) - (input.fineFils || 0);
    if (line.unpaidLeaveDays > 0 && rest > 0) add('unpaid', -rest, { days: line.unpaidLeaveDays, dayFils: Math.round(rest / line.unpaidLeaveDays) }); else add('deductions', -rest);
  } else { add('extras', variable); add('deductions', -deductions); }
  const total = parts.reduce((a, p) => a + p.fils, 0);
  return total === line.netFils ? parts : [{ key: 'net', fils: line.netFils }];
}

const GROUP = { basic: 'salary', housing: 'salary', transport: 'salary', allowances: 'salary', salary: 'salary' };
const COARSE = { overtime: 'extras', commission: 'extras', refund: 'extras', loan: 'deductions', fine: 'deductions', unpaid: 'deductions' };
function byKey(parts, coarse) {
  const out = {}; for (const p of parts) { let k = GROUP[p.key] || p.key; if (coarse) k = COARSE[k] || k; out[k] = (out[k] || 0) + p.fils; } return out;
}
/** What moved since the previous month, biggest first. Falls back to coarse groups when one month has no detail. */
export function changesOf(now, before, coarse) {
  const a = byKey(now, coarse), b = byKey(before, coarse);
  if (now[0]?.key === 'net' || before[0]?.key === 'net') return [];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].map((key) => ({ key, deltaFils: (a[key] || 0) - (b[key] || 0) })).filter((x) => x.deltaFils).sort((x, y) => Math.abs(y.deltaFils) - Math.abs(x.deltaFils));
}

// Wording. Have a native speaker review each language before launch.
const T = {
  en: {
    name: { basic: 'Basic salary', housing: 'Housing', transport: 'Transport', allowances: 'Other allowances', salary: 'Monthly salary', overtime: 'Overtime', commission: 'Commission', refund: 'Expenses paid back', extras: 'Extra pay', loan: 'Loan or advance', fine: 'Fine', unpaid: 'Unpaid days off', deductions: 'Deductions', net: 'Net pay' },
    why: { basic: 'Your fixed basic pay from your contract.', housing: 'Your monthly housing allowance.', transport: 'Your monthly transport allowance.', allowances: 'Other fixed allowances in your contract.', salary: 'Your fixed pay for the month.', overtime: 'Extra hours that were approved this month.', commission: 'Commission added by payroll this month.', refund: 'Money you spent for work, paid back to you.', extras: 'Overtime, commission or other pay added this month.', loan: 'This month’s instalment on money you borrowed from the company.', fine: 'A fine that was approved to come out of your pay.', unpaid: (p) => `${p.days} unpaid day(s) off, at AED ${p.day} a day.`, deductions: 'Amounts taken off this month.', net: 'The amount paid to your bank.' },
    same: (m) => `Your pay is the same as in ${m}.`, more: (x, m) => `You got AED ${x} more than in ${m}.`, less: (x, m) => `You got AED ${x} less than in ${m}.`, first: 'There is no earlier payslip to compare with yet.',
    main: (n, x, up) => `Main reason: ${n}, AED ${x} ${up ? 'more in your favour' : 'less in your favour'}.`,
  },
  ar: {
    name: { basic: 'الراتب الأساسي', housing: 'بدل السكن', transport: 'بدل المواصلات', allowances: 'بدلات أخرى', salary: 'الراتب الشهري', overtime: 'العمل الإضافي', commission: 'العمولة', refund: 'مصروفات مستردة', extras: 'مبالغ إضافية', loan: 'قرض أو سلفة', fine: 'غرامة', unpaid: 'أيام غير مدفوعة', deductions: 'الخصومات', net: 'صافي الراتب' },
    why: { basic: 'راتبك الأساسي الثابت حسب العقد.', housing: 'بدل السكن الشهري.', transport: 'بدل المواصلات الشهري.', allowances: 'بدلات ثابتة أخرى في عقدك.', salary: 'راتبك الثابت لهذا الشهر.', overtime: 'ساعات إضافية تمت الموافقة عليها هذا الشهر.', commission: 'عمولة أضافها قسم الرواتب هذا الشهر.', refund: 'مبالغ دفعتها من أجل العمل وأُعيدت إليك.', extras: 'عمل إضافي أو عمولة أو مبالغ أخرى أضيفت هذا الشهر.', loan: 'قسط هذا الشهر من المبلغ الذي اقترضته من الشركة.', fine: 'غرامة تمت الموافقة على خصمها من راتبك.', unpaid: (p) => `${p.days} يوم غير مدفوع، بقيمة ${p.day} درهم لليوم.`, deductions: 'مبالغ خُصمت هذا الشهر.', net: 'المبلغ المحول إلى حسابك.' },
    same: (m) => `راتبك مساوٍ لراتب ${m}.`, more: (x, m) => `استلمت ${x} درهم أكثر من ${m}.`, less: (x, m) => `استلمت ${x} درهم أقل من ${m}.`, first: 'لا توجد قسيمة راتب سابقة للمقارنة بعد.',
    main: (n, x, up) => `السبب الرئيسي: ${n}، ${x} درهم ${up ? 'زيادة لصالحك' : 'أقل'}.`,
  },
  hi: {
    name: { basic: 'मूल वेतन', housing: 'आवास भत्ता', transport: 'यात्रा भत्ता', allowances: 'अन्य भत्ते', salary: 'मासिक वेतन', overtime: 'ओवरटाइम', commission: 'कमीशन', refund: 'वापस मिला खर्च', extras: 'अतिरिक्त भुगतान', loan: 'लोन या एडवांस', fine: 'जुर्माना', unpaid: 'बिना वेतन की छुट्टी', deductions: 'कटौती', net: 'कुल हाथ में' },
    why: { basic: 'आपके कॉन्ट्रैक्ट का तय मूल वेतन।', housing: 'आपका मासिक आवास भत्ता।', transport: 'आपका मासिक यात्रा भत्ता।', allowances: 'आपके कॉन्ट्रैक्ट के अन्य तय भत्ते।', salary: 'इस महीने का आपका तय वेतन।', overtime: 'इस महीने मंज़ूर हुए अतिरिक्त घंटे।', commission: 'इस महीने जोड़ा गया कमीशन।', refund: 'काम के लिए आपका खर्च, जो आपको वापस मिला।', extras: 'इस महीने जुड़ा ओवरटाइम, कमीशन या अन्य भुगतान।', loan: 'कंपनी से लिए पैसे की इस महीने की किस्त।', fine: 'मंज़ूर हुआ जुर्माना, जो वेतन से कटा।', unpaid: (p) => `${p.days} दिन बिना वेतन की छुट्टी, ${p.day} दिरहम प्रति दिन।`, deductions: 'इस महीने काटी गई रकम।', net: 'आपके बैंक में भेजी गई रकम।' },
    same: (m) => `आपका वेतन ${m} के बराबर है।`, more: (x, m) => `आपको ${m} से ${x} दिरहम ज़्यादा मिले।`, less: (x, m) => `आपको ${m} से ${x} दिरहम कम मिले।`, first: 'तुलना के लिए अभी कोई पुरानी वेतन पर्ची नहीं है।',
    main: (n, x, up) => `मुख्य कारण: ${n}, ${x} दिरहम ${up ? 'का फ़ायदा' : 'की कमी'}।`,
  },
  ur: {
    name: { basic: 'بنیادی تنخواہ', housing: 'رہائش الاؤنس', transport: 'ٹرانسپورٹ الاؤنس', allowances: 'دیگر الاؤنس', salary: 'ماہانہ تنخواہ', overtime: 'اوور ٹائم', commission: 'کمیشن', refund: 'واپس ملا خرچ', extras: 'اضافی ادائیگی', loan: 'قرض یا ایڈوانس', fine: 'جرمانہ', unpaid: 'بغیر تنخواہ چھٹی', deductions: 'کٹوتی', net: 'کل وصولی' },
    why: { basic: 'آپ کے معاہدے کی مقررہ بنیادی تنخواہ۔', housing: 'آپ کا ماہانہ رہائش الاؤنس۔', transport: 'آپ کا ماہانہ ٹرانسپورٹ الاؤنس۔', allowances: 'آپ کے معاہدے کے دیگر مقررہ الاؤنس۔', salary: 'اس مہینے کی آپ کی مقررہ تنخواہ۔', overtime: 'اس مہینے منظور شدہ اضافی گھنٹے۔', commission: 'اس مہینے شامل کیا گیا کمیشن۔', refund: 'کام کے لیے آپ کا خرچ جو آپ کو واپس ملا۔', extras: 'اس مہینے کا اوور ٹائم، کمیشن یا دیگر ادائیگی۔', loan: 'کمپنی سے لیے گئے پیسوں کی اس مہینے کی قسط۔', fine: 'منظور شدہ جرمانہ جو تنخواہ سے کٹا۔', unpaid: (p) => `${p.days} دن بغیر تنخواہ چھٹی، ${p.day} درہم فی دن۔`, deductions: 'اس مہینے کاٹی گئی رقم۔', net: 'آپ کے بینک میں بھیجی گئی رقم۔' },
    same: (m) => `آپ کی تنخواہ ${m} کے برابر ہے۔`, more: (x, m) => `آپ کو ${m} سے ${x} درہم زیادہ ملے۔`, less: (x, m) => `آپ کو ${m} سے ${x} درہم کم ملے۔`, first: 'موازنے کے لیے ابھی کوئی پچھلی تنخواہ کی رسید نہیں ہے۔',
    main: (n, x, up) => `اصل وجہ: ${n}، ${x} درہم ${up ? 'کا فائدہ' : 'کی کمی'}۔`,
  },
  ml: {
    name: { basic: 'അടിസ്ഥാന ശമ്പളം', housing: 'താമസ അലവൻസ്', transport: 'യാത്രാ അലവൻസ്', allowances: 'മറ്റ് അലവൻസുകൾ', salary: 'മാസ ശമ്പളം', overtime: 'ഓവർടൈം', commission: 'കമ്മീഷൻ', refund: 'തിരികെ കിട്ടിയ ചെലവ്', extras: 'അധിക തുക', loan: 'ലോൺ അല്ലെങ്കിൽ അഡ്വാൻസ്', fine: 'പിഴ', unpaid: 'ശമ്പളമില്ലാത്ത അവധി', deductions: 'കിഴിവുകൾ', net: 'കൈയിൽ കിട്ടിയത്' },
    why: { basic: 'കരാറിലെ സ്ഥിരം അടിസ്ഥാന ശമ്പളം.', housing: 'മാസം തോറുമുള്ള താമസ അലവൻസ്.', transport: 'മാസം തോറുമുള്ള യാത്രാ അലവൻസ്.', allowances: 'കരാറിലെ മറ്റ് സ്ഥിരം അലവൻസുകൾ.', salary: 'ഈ മാസത്തെ സ്ഥിരം ശമ്പളം.', overtime: 'ഈ മാസം അംഗീകരിച്ച അധിക മണിക്കൂറുകൾ.', commission: 'ഈ മാസം ചേർത്ത കമ്മീഷൻ.', refund: 'ജോലിക്കായി നിങ്ങൾ ചെലവാക്കിയ പണം തിരികെ തന്നത്.', extras: 'ഈ മാസത്തെ ഓവർടൈം, കമ്മീഷൻ അല്ലെങ്കിൽ മറ്റ് തുക.', loan: 'കമ്പനിയിൽ നിന്ന് എടുത്ത പണത്തിന്റെ ഈ മാസത്തെ തവണ.', fine: 'ശമ്പളത്തിൽ നിന്ന് എടുക്കാൻ അംഗീകരിച്ച പിഴ.', unpaid: (p) => `ശമ്പളമില്ലാത്ത ${p.days} ദിവസം, ദിവസം ${p.day} ദിർഹം.`, deductions: 'ഈ മാസം കുറച്ച തുക.', net: 'നിങ്ങളുടെ ബാങ്കിലേക്ക് അയച്ച തുക.' },
    same: (m) => `നിങ്ങളുടെ ശമ്പളം ${m} മാസത്തേതിന് തുല്യമാണ്.`, more: (x, m) => `${m} മാസത്തേക്കാൾ ${x} ദിർഹം കൂടുതൽ കിട്ടി.`, less: (x, m) => `${m} മാസത്തേക്കാൾ ${x} ദിർഹം കുറവ് കിട്ടി.`, first: 'താരതമ്യം ചെയ്യാൻ മുൻ ശമ്പള സ്ലിപ്പ് ഇതുവരെ ഇല്ല.',
    main: (n, x, up) => `പ്രധാന കാരണം: ${n}, ${x} ദിർഹം ${up ? 'കൂടുതൽ' : 'കുറവ്'}.`,
  },
  tl: {
    name: { basic: 'Basic na sahod', housing: 'Pabahay', transport: 'Pamasahe', allowances: 'Iba pang allowance', salary: 'Buwanang sahod', overtime: 'Overtime', commission: 'Komisyon', refund: 'Ibinalik na gastos', extras: 'Dagdag na bayad', loan: 'Utang o advance', fine: 'Multa', unpaid: 'Araw na walang bayad', deductions: 'Mga kaltas', net: 'Natanggap' },
    why: { basic: 'Ang nakapirming basic pay sa iyong kontrata.', housing: 'Buwanang allowance para sa pabahay.', transport: 'Buwanang allowance para sa pamasahe.', allowances: 'Iba pang nakapirming allowance sa kontrata.', salary: 'Ang nakapirming sahod mo ngayong buwan.', overtime: 'Mga dagdag na oras na naaprubahan ngayong buwan.', commission: 'Komisyong idinagdag ngayong buwan.', refund: 'Ginastos mo para sa trabaho na ibinalik sa iyo.', extras: 'Overtime, komisyon o iba pang idinagdag ngayong buwan.', loan: 'Hulog ngayong buwan sa hiniram mo sa kumpanya.', fine: 'Multang inaprubahang ikaltas sa sahod.', unpaid: (p) => `${p.days} araw na walang bayad, AED ${p.day} kada araw.`, deductions: 'Mga ikinaltas ngayong buwan.', net: 'Ang halagang ipinadala sa bangko mo.' },
    same: (m) => `Pareho ang sahod mo noong ${m}.`, more: (x, m) => `Mas mataas nang AED ${x} kaysa noong ${m}.`, less: (x, m) => `Mas mababa nang AED ${x} kaysa noong ${m}.`, first: 'Wala pang naunang payslip na maikukumpara.',
    main: (n, x, up) => `Pangunahing dahilan: ${n}, AED ${x} na ${up ? 'dagdag' : 'bawas'}.`,
  },
};
const LOCALE = { en: 'en-GB', ar: 'ar-AE-u-nu-latn', hi: 'hi-IN', ur: 'ur-PK', ml: 'ml-IN', tl: 'fil-PH' };
export const aed = (fils) => (Math.abs(fils) / 100).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const monthName = (period, lang) => new Date(`${period}-01T00:00:00Z`).toLocaleDateString(LOCALE[lang], { month: 'long', timeZone: 'UTC' });

export function explainPayslip({ line, input, prevLine, prevInput, comp, period, prevPeriod, lang = 'en' }) {
  const L = T[LANGS.includes(lang) ? lang : 'en']; const lg = LANGS.includes(lang) ? lang : 'en';
  const parts = partsOf(line, input, comp);
  const lines = parts.map((p) => ({ key: p.key, name: L.name[p.key], amountFils: p.fils, why: typeof L.why[p.key] === 'function' ? L.why[p.key]({ days: p.days, day: aed(p.dayFils || 0) }) : L.why[p.key] }));
  let headline = L.first, reason = '', deltaFils = null, changes = [];
  if (prevLine) {
    deltaFils = line.netFils - prevLine.netFils; const m = monthName(prevPeriod, lg);
    headline = !deltaFils ? L.same(m) : deltaFils > 0 ? L.more(aed(deltaFils), m) : L.less(aed(deltaFils), m);
    changes = changesOf(parts, partsOf(prevLine, prevInput, comp), !input || !prevInput).map((c) => ({ ...c, name: L.name[c.key] }));
    const top = deltaFils ? changes.find((c) => Math.sign(c.deltaFils) === Math.sign(deltaFils)) : null;
    if (top) reason = L.main(top.name, aed(top.deltaFils), top.deltaFils > 0);
  }
  return { lang: lg, period, prevPeriod: prevLine ? prevPeriod : null, netFils: line.netFils, deltaFils, headline, reason, lines, changes, speech: [headline, reason, ...lines.map((x) => `${x.name}: ${aed(x.amountFils)}. ${x.why}`)].filter(Boolean).join(' ') };
}
