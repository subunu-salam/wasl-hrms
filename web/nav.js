// Every page's name lives here once: menu, page title, phone tab, breadcrumb and search all read from this file.
// en / ar = the name people see · d = one line on what it is for · r = who can open it
// also = words people may type instead, including what other HR systems call the same thing.
// Roles: H = HR, M = manager, P = payroll, C = payroll approver. Employees use the EMP pages.
const p = (en, ar, d, r, also = '', icon) => ({ en, ar, d, r, also, icon });

// Same pages, same addresses for HR and employees; HR sees extra tools on them.
const COMMUNITY = {
  community: p('Announcements', 'الإعلانات', 'News for everyone, a team or chosen people', 'HMPCE', 'community, news, notice board, feeds, posts, town hall, events, poll, company wall', 'M3 10v4h4l6 4V6L7 10zM17 9a4 4 0 0 1 0 6'),
  chat: p('Chat', 'المحادثات', 'Message everyone, a team or one person', 'HMPCE', 'community chat, messages, cliq, slack, teams, whatsapp, group chat, dm, talk to hr', 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5'),
  acks: p('Acknowledgements', 'الإقرارات', 'Read, then tick or sign', 'HMPCE', 'sign, signature, e-sign, consent, undertaking, must read, declaration, agreement, forms, confirm', 'M4 20h16M5 15l9-9 3 3-9 9H5zM13 7l3 3'),
};
// Pages everyone has: "mine" for each person, plus the team or company side for managers and HR.
const SHARED = {
  help: p('Help', 'المساعدة', 'Find an answer or ask a question', 'HMPCE', 'helpdesk, help desk, tickets, faq, support, it support, question, query, cases', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 17v.01M12 14a2.8 2.8 0 1 0-2.8-3'),
  training: p('Training', 'التدريب', 'Courses, quizzes and certificates', 'HMPCE', 'lms, learning, courses, certificate, certification, quiz, e-learning, safety training, upskilling', 'M3 9l9-5 9 5-9 5zM7 11.5V16c0 1.5 2.2 3 5 3s5-1.5 5-3v-4.5M21 9v6'),
  timesheets: p('Timesheets', 'سجلات العمل', 'Hours by project', 'HMPCE', 'project, projects, billable hours, time log, client hours, job costing', 'M4 5h16v15H4zM4 9h16M8 3v4M16 3v4M8 13h2M12 13h2M8 16h2M12 16h2'),
  trips: p('Business trips', 'رحلات العمل', 'Ask, get approval, add receipts', 'HMPCE', 'travel, travel desk, travel request, per diem, trip advance, work travel', 'M4 8h16v12H4zM9 8V5h6v3M4 13h16'),
  visits: p('Field visits', 'الزيارات الميدانية', 'Check in at a customer', 'HMPCE', 'customer visit, client visit, field trip, sales visit, site visit, gps', 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'),
  talks: p('One-to-ones', 'اللقاءات الفردية', 'Talk notes and growth plans', 'HMPCE', '1:1, one on one, check-in talk, development plan, idp, growth plan, career, feedback talk', 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19a5 5 0 0 1 9-3 5 5 0 0 1 9 3'),
};
export const PAGES = {
  dash: p('Home', 'الرئيسية', 'What needs you today', 'HMPC', 'dashboard, command center, my space, overview'),
  approvals: p('Approvals', 'الموافقات', 'Everything waiting for your yes', 'HMPC', 'inbox, pending requests, to do, tasks, workflow, review', 'M9 12l2 2 4-5M4 5h16v14H4z'),
  requests: p('Letters & requests', 'الخطابات والطلبات', 'All letters, bank changes and queries', 'H', 'request centre, request hub, salary certificate, noc, experience letter'),
  claims: p('Expense claims', 'مطالبات المصروفات', 'Every claim and its receipt', 'HMPC', 'reimbursement, travel expenses, receipts', 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6'),

  aprules: p('Stand-ins & rules', 'البدلاء والقواعد', 'Who approves while you are away', 'HMPC', 'delegate, delegation, approval workflow, approval matrix, escalation, out of office, substitute', 'M8 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2 20a6 6 0 0 1 12 0M16 8h6M19 5l3 3-3 3'),

  ...COMMUNITY,
  ...SHARED,

  emp: p('Employees', 'الموظفون', 'Profiles, documents and contracts', 'HMPC', 'staff, people, directory, core hr, my team, reportees, employee information'),
  tree: p('Company tree', 'الهيكل التنظيمي', 'Who reports to whom', 'HMPC', 'org chart, organisation chart, organization tree, reporting to, hierarchy', 'M12 3v5M5 16v-4h14v4M12 8v4M3 16h4v4H3zM10 16h4v4h-4zM17 16h4v4h-4z'),
  perf: p('Performance', 'الأداء', 'Reviews and goals', 'HM', 'okr, kra, kpi, appraisal, 360, probation review, goals', 'M3 17l6-6 4 4 8-8M15 7h6v6'),
  grid: p('Talent grid', 'مصفوفة المواهب', 'Who is ready for more', 'HM', '9 box, nine box, 9-box, succession, potential, high performers', 'M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16'),
  payrev: p('Pay review', 'مراجعة الرواتب', 'Raises for the year, within a budget', 'HMC', 'increment, appraisal, salary review, compensation, raise, promotion', 'M4 17l5-5 4 4 7-8M15 8h5v5M4 21h16'),
  reflect: p('Wellbeing', 'الرفاهية', 'How the team feels, as averages', 'H', 'wellness, mood, pulse, happiness'),
  surveys: p('Surveys', 'الاستبيانات', 'Ask the team, see thank-yous', 'HM', 'engagement, enps, recognition, kudos', 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5'),
  gear: p('Equipment', 'المعدات', 'Laptops, phones and tools', 'HM', 'assets, asset management, laptop, sim, uniform', 'M4 5h16v11H4zM2 20h20'),
  insure: p('Insurance & perks', 'التأمين والمزايا', 'Medical cover and staff offers', 'HPC', 'benefits, medical insurance, health card, dependents cover', 'M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6zM12 9v6M9 12h6'),
  policies: p('Policies', 'السياسات', 'Handbook, and who has read it', 'HMPC', 'handbook, files, policy documents, company rules', 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM9 8h6M9 12h6'),

  attendance: p('Attendance', 'الحضور', 'Who is in, late or away today', 'HMP', 'check-in, clock in, sign in, punch, time clock, selfie, gps'),
  fix: p('Fix attendance', 'تصحيح الحضور', 'Missed or wrong clock-ins', 'HM', 'regularization, regularisation, correction, missed punch, missing punch, attendance adjustment', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2'),
  shifts: p('Shifts', 'المناوبات', 'Plan and publish the rota', 'HM', 'roster, rota, shift scheduling, shift planner', 'M4 5h16v15H4zM4 9h16M8 3v4M16 3v4M8 13h3v3H8z'),
  shifttypes: p('Shift types', 'أنواع المناوبات', 'Start, end and break times', 'HM', 'shift templates, shift settings', 'M4 5h16v15H4zM4 9h16'),
  leave: p('Leave', 'الإجازات', 'All leave requests', 'HMPC', 'time off, vacation, holiday request, pto, sick, sick leave, annual leave, maternity, comp off, lop, absence'),
  away: p("Who's away", 'من في إجازة', 'Team calendar for the month', 'HMPC', 'leave calendar, team calendar, who is off, out of office'),
  holidays: p('Holidays', 'العطل الرسمية', 'Public holidays and Ramadan hours', 'HMPC', 'public holidays, ramadan, eid, calendar', 'M4 6h16v14H4zM4 10h16M9 3v4M15 3v4M12 13v4M10 15h4'),

  pay: p('Payroll', 'الرواتب', 'Calculate, approve, send to the bank', 'HPC', 'run payroll, pay run, salary, wps, sif, bank file, payslips, wages'),
  ot: p('Overtime', 'العمل الإضافي', 'Approve extra hours', 'HPC', 'extra hours, ot, overtime request', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2M19 3v4M17 5h4'),
  loans: p('Loans & advances', 'القروض والسلف', 'Money lent, fines and instalments', 'HPC', 'salary advance, loan, fine, deduction, emi', 'M3 7h18v11H3zM12 10v5M7 12h.01M17 12h.01'),
  air: p('Air tickets', 'تذاكر السفر', 'Yearly tickets or cash instead', 'HPC', 'airfare, flight, leave travel allowance, lta, ticket allowance', 'M3 14l18-8-6 15-3-6z'),
  eosb: p('End of service', 'نهاية الخدمة', 'Gratuity and final pay', 'HPC', 'gratuity, eosb, final settlement, full and final, fnf, resignation, termination, exit'),
  leaving: p('Leaving checklist', 'قائمة المغادرة', 'Every step when someone leaves', 'H', 'offboarding, exit process, resignation, separation, clearance', 'M10 17l5-5-5-5M15 12H3M21 3v18'),
  acc: p('Accounting', 'المحاسبة', 'Journals, bank rejections, checks', 'HPC', 'journal, reconciliation, xero, zoho books, quickbooks, general ledger, bank rejection', 'M5 3h14v18H5zM9 7h6M9 11h2M13 11h2M9 15h2M13 15h2'),

  jobs: p('Jobs', 'الوظائف', 'Open positions and careers page', 'HM', 'requisitions, vacancies, job openings, recruitment, manpower planning', 'M3 8h18v12H3zM8 8V5h8v3M3 13h18'),
  aihire: p('Hire with AI', 'التوظيف بالذكاء الاصطناعي', 'Describe the hire, approve the plan', 'H', 'hiring agent, ai agent', 'M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4z'),
  ats: p('Candidates', 'المرشحون', 'Applicants, stage by stage', 'HM', 'applicant tracker, ats, applicants, pipeline, recruit, cv'),
  joining: p('Joining', 'الانضمام', 'Everything ready before day one', 'HM', 'onboarding, new joiner, induction, pre-boarding, new hire, buddy, first day', 'M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M9 8l4 4-4 4M13 12H3'),
  offers: p('Offers', 'عروض العمل', 'Offer letters and signatures', 'HM', 'offer letter, e-sign', 'M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h3'),

  docs: p('Visas & IDs', 'التأشيرات والهويات', 'What expires, and when', 'HMPC', 'document radar, compliance, passport, emirates id, visa expiry, labour card, trade licence, document tracking'),
  cases: p('Visa cases', 'معاملات التأشيرات', 'Renewals and cancellations, step by step', 'HM', 'pro, immigration, visa process, visa renewal, cancellation', 'M4 4h16v16H4zM8 9h8M8 13h8M8 17h4'),
  family: p('Family visas', 'تأشيرات العائلة', 'Visas for employees’ families', 'H', 'dependents, dependants, spouse, children', 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21v-1a6 6 0 0 1 12 0v1M17 12a3 3 0 1 0 0-6M22 20v-1a5 5 0 0 0-4-4.9'),
  emi: p('Emiratisation', 'التوطين', 'Your target and who counts', 'HPC', 'nafis, emirati quota, tawteen, saudization, nationalization'),
  hirefine: p('Hire or pay the fine', 'التوظيف أم الغرامة', 'Compare the two costs', 'HP', 'emiratisation roi, nafis calculator', 'M5 21V3M5 4h12l-2 4 2 4H5'),
  fines: p('Fine meter', 'عداد الغرامات', 'What lateness could cost you', 'HPC', 'penalties, fines, overstay, risk, compliance risk', 'M4 18a8 8 0 1 1 16 0M12 18l4-6'),
  audit: p('Audit log', 'سجل التدقيق', 'Every change, who and when', 'H', 'history, activity log, audit trail'),

  rep: p('Reports', 'التقارير', 'Build, export and schedule', 'HMPC', 'analytics, insights, export, csv, custom report', 'M4 4h16v16H4zM8 16v-4M12 16V8M16 16v-6'),
  yearly: p('Yearly report', 'التقرير السنوي', 'The whole year on one page', 'HMPC', 'annual report, year end, year in review, yearly summary, end of year, board report', 'M4 4h16v16H4zM8 8h8M8 12h3v4H8zM14 12h2v4h-2z'),
  renewals: p('Renewal costs', 'تكاليف التجديد', 'Visa and insurance spend ahead', 'HPC', 'cash flow, forecast, budget', 'M3 3v18h18M7 15l4-4 3 3 6-7'),
  retention: p('Retention', 'الاحتفاظ بالموظفين', 'Where people may leave', 'H', 'attrition, turnover, flight risk', 'M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10z'),

  setup: p('Settings', 'الإعدادات', 'Company setup and checklist', 'H', 'setup, configuration, go-live, admin, operations, preferences'),
  switch: p('Switch to Wasl', 'الانتقال إلى وصل', 'Bring staff from your old system', 'H', 'import, migration, zoho, bayzat, excel, csv, move data', 'M4 8h13l-3-3M20 16H7l3 3'),
  facecfg: p('Face ID & tablets', 'بصمة الوجه والأجهزة اللوحية', 'Look & Verify, enrolment and links', 'H', 'kiosk, look and verify, biometric, facial recognition, tablet link', 'M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9v1M15 9v1M9.5 16a4 4 0 0 0 5 0'),
  devices: p('Attendance devices', 'أجهزة الحضور', 'Fingerprint and gate machines', 'H', 'biometric device, zkteco, hikvision, fingerprint', 'M6 3h12v18H6zM10 18h4'),
  paypolicy: p('Pay settings', 'إعدادات الرواتب', 'Overtime rules and rest days', 'HPC', 'payroll policy, payroll settings', 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1'),
  api: p('Integrations', 'التكاملات', 'Connect other systems', 'H', 'api, webhooks, connectors, slack, whatsapp', 'M9 7V3M15 7V3M7 7h10v5a5 5 0 0 1-10 0zM12 17v4'),
  rules: p('UAE rules', 'قواعد الإمارات', 'The law figures Wasl uses', 'H', 'rules registry, rule packs, labour law', 'M12 3v18M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z'),
  system: p('System status', 'حالة النظام', 'Background work and errors', 'H', 'background jobs, queue, logs', 'M3 12h4l3-8 4 16 3-8h4'),
  privacy: p('AI & privacy', 'الذكاء الاصطناعي والخصوصية', 'What AI may do', 'H', 'ai settings, data protection, pdpl', 'M6 11V8a6 6 0 0 1 12 0v3M5 11h14v10H5z'),
};

export const EMP_PAGES = {
  ehome: p('Home', 'الرئيسية', 'Your day at a glance', 'E', 'dashboard, my space'),
  ...COMMUNITY,
  ...SHARED,
  ejoin: p('My first weeks', 'أسابيعي الأولى', 'What to do when you start', 'E', 'onboarding, joining, induction, new joiner, buddy', 'M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M9 8l4 4-4 4M13 12H3'),
  eclock: p('Attendance', 'الحضور', 'Clock in, clock out, your hours', 'E', 'check-in, sign in, punch, face id'),
  efix: p('Fix attendance', 'تصحيح الحضور', 'Forgot to clock in or out?', 'E', 'regularization, regularisation, correction, missed punch', PAGES.fix.icon),
  eshift: p('Shifts', 'مناوباتي', 'Your next four weeks', 'E', 'roster, rota, my shift'),
  eleave: p('Leave', 'الإجازات', 'Ask for leave, see what is left', 'E', 'time off, vacation, sick, holiday request, comp off, balance'),
  eaway: p("Who's away", 'من في إجازة', 'Who is off in your team', 'E', 'team calendar'),
  etree: p('Company tree', 'الهيكل التنظيمي', 'Who reports to whom', 'E', 'org chart, manager, colleagues', PAGES.tree.icon),
  epay: p('Payslips', 'قسائم الرواتب', 'Your pay, explained line by line', 'E', 'salary, salary slip, pay, wages, my finances'),
  eclaims: p('Expense claims', 'مطالبات المصروفات', 'Get money back', 'E', 'reimbursement, receipt, travel', PAGES.claims.icon),
  eloans: p('Loans & air ticket', 'السلف وتذكرة السفر', 'Advances and your yearly ticket', 'E', 'salary advance, loan, airfare, flight', PAGES.loans.icon),
  ereq: p('Letters & requests', 'الخطابات والطلبات', 'Certificates, bank changes, queries', 'E', 'salary certificate, noc, experience letter, resignation'),
  edocs: p('My documents', 'وثائقي', 'Visa, Emirates ID, passport', 'E', 'visa, emirates id, passport, files'),
  ethings: p('Equipment & visa', 'المعدات والتأشيرة', 'Company items and visa steps', 'E', 'assets, laptop, visa status, family', PAGES.gear.icon),
  einsure: p('Insurance & perks', 'التأمين والمزايا', 'Your card, clinics and offers', 'E', 'medical card, hospital, clinic, benefits, discounts', PAGES.insure.icon),
  epolicies: p('Policies', 'السياسات', 'Company rules in plain words', 'E', 'handbook, files', PAGES.policies.icon),
  etag: p('My ID card', 'بطاقتي', 'Show it at the site', 'E', 'id tag, badge, qr'),
  egoals: p('Goals', 'أهدافي', 'What you are working towards', 'E', 'okr, kra, objectives', PAGES.perf.icon),
  efeed: p('Feedback', 'الملاحظات', 'Feedback people asked you for', 'E', 'reviews, 360, appraisal', PAGES.surveys.icon),
  ethanks: p('Thank someone', 'اشكر زميلاً', 'Say thanks, see the wall', 'E', 'recognition, kudos, badges', 'M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10z'),
  ereflect: p('How I feel', 'كيف أشعر', 'A private 20-second check', 'E', 'wellbeing, wellness, mood, pulse'),
  esurveys: p('Surveys', 'الاستبيانات', 'Short questions from HR', 'E', 'enps, poll', PAGES.surveys.icon),
  eask: p('Ask Wasl', 'اسأل وصل', 'Type or talk, in your language', 'E', 'hr assistant, voice assistant, help, chat, zia', 'M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4z'),
};

// Menu order. Each entry is a page, or a family: pages that share one menu item and switch with tabs on the page.
const G = (key, label, labelAr, items) => ({ key, label, labelAr, items: items.map((x) => (Array.isArray(x) ? x : [x])) });
export const MENU = [
  G('home', 'Home', 'الرئيسية', ['dash']),
  G('approvals', 'Approvals', 'الموافقات', [['approvals', 'requests', 'help', 'claims', 'aprules']]),
  G('community', 'Community', 'المجتمع', [['community', 'chat', 'acks']]),
  G('people', 'People', 'الموظفون', ['emp', 'tree', ['perf', 'talks', 'grid', 'payrev'], 'training', ['reflect', 'surveys'], 'gear', 'insure', 'policies']),
  G('time', 'Time', 'الوقت', [['attendance', 'fix', 'visits'], ['shifts', 'shifttypes'], 'timesheets', 'leave', 'trips', 'away', 'holidays']),
  G('pay', 'Pay', 'الرواتب', ['pay', 'ot', 'loans', 'air', ['eosb', 'leaving'], 'acc']),
  G('hiring', 'Hiring', 'التوظيف', [['jobs', 'aihire'], 'ats', 'offers', 'joining']),
  G('comp', 'Compliance', 'الامتثال', [['docs', 'cases', 'family'], ['emi', 'hirefine'], 'fines', 'audit']),
  G('reports', 'Reports', 'التقارير', ['rep', 'yearly', 'renewals', 'retention']),
];
export const SETTINGS = G('settings', 'Settings', 'الإعدادات', [['setup', 'switch', 'facecfg', 'devices', 'paypolicy', 'api', 'rules', 'system', 'privacy']]);
export const EMP_MENU = [
  G('home', 'Home', 'الرئيسية', ['ehome']),
  G('community', 'Community', 'المجتمع', [['community', 'chat', 'acks']]),
  G('time', 'My time', 'وقتي', [['eclock', 'efix', 'visits'], 'eshift', 'timesheets', 'eleave', 'trips', ['eaway', 'etree']]),
  G('pay', 'My pay', 'راتبي', ['epay', 'eclaims', 'eloans']),
  G('req', 'My requests', 'طلباتي', [['help', 'ereq'], 'edocs', 'ethings', 'einsure', 'epolicies', 'etag']),
  G('growth', 'My growth', 'تطوري', ['training', ['talks', 'egoals', 'efeed'], 'ejoin', 'ethanks', ['ereflect', 'esurveys']]),
  G('ask', 'Ask Wasl', 'اسأل وصل', ['eask']),
];
export const PHONE = { staff: ['dash', 'approvals', 'community', 'emp', 'attendance', 'pay', 'docs'], emp: ['ehome', 'community', 'eclock', 'eleave'] };

// Old addresses (bookmarks, notifications already sent) keep working.
export const OLD = { payplus: 'loans', timeplus: 'fix', people: 'claims', talent: 'jobs', insights: 'renewals', platform: 'rep', me: 'ehome', eservices: 'eclaims', epeople: 'eclaims', egrowth: 'egoals', eperf: 'efeed', eengage: 'ethanks', evoice: 'eask', eai: 'eask' };

const ROLE = { hr_admin: 'H', manager: 'M', payroll_maker: 'P', payroll_checker: 'C' };
export const allPages = { ...PAGES, ...EMP_PAGES };
export function pagesFor(roles, staff) {
  if (!staff) return Object.keys(EMP_PAGES);
  const mine = roles.includes('owner') ? 'HMPC' : roles.map((x) => ROLE[x] || '').join('');
  return Object.keys(PAGES).filter((k) => [...PAGES[k].r].some((x) => mine.includes(x)));
}
export const groupsOf = (staff) => (staff ? [...MENU, SETTINGS] : EMP_MENU);
export const groupOf = (m) => [...MENU, SETTINGS, ...EMP_MENU].find((g) => g.items.some((f) => f.includes(m)));
export const familyOf = (m) => groupOf(m)?.items.find((f) => f.includes(m)) || [m];

/** Search pages by name, description or the word another HR system uses. Returns [{id, via}] best first. */
export function findPages(q, allowed) {
  const s = q.toLowerCase().trim(); if (!s) return allowed.map((id) => ({ id }));
  const out = [];
  for (const id of allowed) {
    const x = allPages[id]; const name = x.en.toLowerCase(); const also = x.also ? x.also.split(', ') : [];
    let score = 0, via = '';
    if (name === s || x.ar === q.trim()) score = 100; else if (name.startsWith(s)) score = 80; else if (name.split(/\W+/).some((w) => w.startsWith(s))) score = 60; else if (x.ar.includes(q.trim())) score = 55;
    else { const hit = also.find((w) => w === s) || also.find((w) => w.startsWith(s)) || (s.length > 3 && also.find((w) => w.includes(s) || s.includes(w) && w.length > 3)); if (hit) { score = hit === s ? 70 : 45; via = hit; } else if (s.length > 2 && x.d.toLowerCase().includes(s)) score = 20; }
    if (score) out.push({ id, via, score });
  }
  return out.sort((a, b) => b.score - a.score);
}
