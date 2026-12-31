/* A stand-in for the database, for checking the page with made-up data. Never used on the live page. */
window.HUBPUSHDEV = (function () { var sub = null, perm = 'default';
  return { supported: function () { return !window.FAKE_NOPUSH; }, permission: function () { return perm; }, ask: function () { perm = window.FAKE_PUSHDENY ? 'denied' : 'granted'; return Promise.resolve(perm); },
    current: function () { return Promise.resolve(sub); },
    subscribe: function (key) { window.FAKE_PUSHKEY = key; var j = { endpoint: 'https://push.example.com/device-1', keys: { p256dh: new Array(61).join('p'), auth: new Array(21).join('a') } };
      sub = { endpoint: j.endpoint, toJSON: function () { return j; }, unsubscribe: function () { sub = null; return Promise.resolve(true); } }; return Promise.resolve(sub); } }; })();
window.HUBFAKE = (function () {
  var now = Date.now(), DAY = 864e5, H = 36e5;
  var at = function (days, hour) { var d = new Date(now + days * DAY); d.setHours(hour == null ? 10 : hour, 0, 0, 0); return d.toISOString(); };
  var role = window.FAKE_ROLE === undefined ? 'owner' : window.FAKE_ROLE, session = window.FAKE_SIGNED_OUT ? null : { user: { email: 'pat@example.com' } };
  var people = ['Alex Sample', 'Jordan Example', 'Sam Madeup'];
  var pay = [], n = 0;
  var addPay = function (days, amount, type, adj, client, inv) { pay.push({ id: 'p' + (++n), record_type: type, adjustment_type: adj || 'PAYMENT', amount: amount, entry_date: at(days, 14), invoice_id: inv ? 'i' + inv : null, invoice_number: inv ? String(inv) : null, client_name: client }); };
  addPay(0, 180, 'JobberPaymentsCreditCardPaymentRecord', null, 'Maple Street Dental', 2101); addPay(0, 240.5, 'JobberPaymentsCreditCardPaymentRecord', null, 'The Okafor Family', 2102);
  addPay(-1, 320, 'JobberPaymentsACHPaymentRecord', null, 'Birch Hill Realty', 2103); addPay(-1, 95, 'CashPaymentRecord', null, 'Rosa Madeup', 2104);
  addPay(-2, 150, 'CheckPaymentRecord', null, 'Town Example Office', 2105); addPay(-3, 60, 'JobberPaymentsRefundPaymentRecord', 'REFUND', 'The Okafor Family', 2090);
  for (var i = 4; i < 45; i++) addPay(-i, 120 + (i * 37) % 200, i % 5 ? 'JobberPaymentsCreditCardPaymentRecord' : 'CheckPaymentRecord', null, 'Client ' + (i % 9), 2000 + i);
  var inv = function (num, status, client, cid, total, bal, dueDays) { return { id: 'i' + num, invoice_number: String(num), status: status, client_id: cid, client_name: client, issued_date: at(dueDays - 14), due_date: at(dueDays), total: total, balance: bal, created_at: at(dueDays - 15), web_uri: 'https://secure.getjobber.com/invoices/' + num, subject: 'Home cleaning', job_title: 'Recurring clean' }; };
  var invoices = [inv(2050, 'past_due', 'Town Example Office', 'c1', 640, 640, -48), inv(2061, 'past_due', 'Town Example Office', 'c1', 320, 320, -20), inv(2070, 'past_due', 'Maple Sample Dental', 'c2', 410, 410, -9),
    inv(2110, 'awaiting_payment', 'Birch Hill Realty', 'c3', 275, 275, 6), inv(2111, 'sent_not_due', 'The Okafor Family', 'c4', 180, 180, 10), inv(2120, 'draft', 'Maple Street Dental', 'c5', 210, 210, 14), inv(2121, 'draft', 'Rosa Madeup', 'c6', 145, 145, 14),
    inv(2030, 'paid', 'Client 3', 'c7', 200, 40, -60)];
  for (var k = 2101; k <= 2105; k++) invoices.push(inv(k, 'paid', 'x', 'c9', 200, 0, -1));
  var visits = [], entries = [], v = 0;
  var invDay = (new Date(now - DAY)).getDay() === 0 ? -2 : -1;   // the clean invoice 2111 is for: the last day with visits (none on Sundays)
  var addVisit = function (days, hour, client, crew, done, clocked, lateMin) {
    var id = 'v' + (++v), te = [];
    if (clocked) crew.forEach(function (name, ix) { var eid = 't' + id + ix; te.push(eid); var s = new Date(new Date(at(days, hour)).getTime() + (lateMin || 0) * 60000);
      entries.push({ id: eid, start_at: s.toISOString(), end_at: done ? new Date(s.getTime() + 2.5 * H).toISOString() : null, seconds: done ? 9000 : 0, approved: days < -2, ticking: !done, user_name: name, job_number: 300 + v }); });
    visits.push({ id: id, title: '', start_at: at(days, hour), end_at: new Date(new Date(at(days, hour)).getTime() + 2.5 * H).toISOString(), all_day: false, is_complete: !!done, client_name: client, job_number: 300 + v, job_title: 'Recurring clean', job_web_uri: 'https://secure.getjobber.com/work_orders/' + (300 + v), assigned_names: crew, time_entry_ids: te,
      client_id: { 'The Okafor Family': 'c4', 'Maple Street Dental': 'c5', 'Birch Hill Realty': 'c3' }[client], price: 150, street: '12 Sample Rd', city: 'Nashua', invoice_id: client === 'The Okafor Family' && days === invDay ? 'i2111' : null, invoice_number: client === 'The Okafor Family' && days === invDay ? '2111' : null });
  };
  var lateDay = (new Date(now - 2 * DAY)).getDay() === 0 ? -4 : -2;   // the one late arrival, never on a Sunday (no visits then)
  for (var d = -9; d <= 13; d++) { if (((new Date(now + d * DAY)).getDay()) === 0) continue;
    addVisit(d, 9, 'The Okafor Family', [people[0]], d < 0, d < 0, d === lateDay ? 25 : 0); addVisit(d, 12, 'Maple Street Dental', [people[1], people[2]], d < 0, d < 0 && d !== -3, 4);
    if (d % 2 === 0) addVisit(d, 15, 'Birch Hill Realty', d === 3 ? [] : [people[2]], d < 0, d < 0, 0); }
  var jobRows = visits.map(function (x) { return { job_number: x.job_number, title: x.job_title, status: 'active', client_name: x.client_name, completed_at: null, end_at: at(400), done_uninvoiced_total: 0, done_uninvoiced_visits: 0, web_uri: x.job_web_uri }; });
  var DB = {
    jobber_payments: pay, jobber_invoices: invoices,
    jobber_jobs: [{ job_number: 310, title: 'Recurring clean', status: 'requires_invoicing', client_name: 'Rosa Madeup', completed_at: null, end_at: at(400), done_uninvoiced_total: 290, done_uninvoiced_visits: 2, web_uri: 'https://secure.getjobber.com/work_orders/310' },
      { job_number: 288, title: 'Move-out clean', status: 'archived', client_name: 'Client 2', completed_at: at(-90), end_at: at(-90), done_uninvoiced_total: 120, done_uninvoiced_visits: 1, web_uri: '' }].concat(jobRows),
    jobber_requests: [{ title: 'Weekly office clean', status: 'new', client_name: 'Pine Road Vet', contact_name: '', source: 'Website', created_at: at(-1), web_uri: 'https://secure.getjobber.com/requests/1' }, { title: 'Old one', status: 'converted', client_name: 'Client 1', created_at: at(-30), web_uri: '' }],
    jobber_quotes: [{ quote_number: '88', title: 'Deep clean', status: 'awaiting_response', client_name: 'Pine Road Vet', sent_at: at(-2), created_at: at(-3), web_uri: 'https://secure.getjobber.com/quotes/88' }],
    jobber_clients: [{ id: 'c1', name: 'Town Example Office', email: 'office@example.com', phone: '555-0100', web_uri: 'https://secure.getjobber.com/clients/1', is_lead: false, is_archived: false, created_at: at(-400) },
      { id: 'c2', name: 'Maple Sample Dental', email: '', phone: '555-0101', web_uri: '', is_lead: false, is_archived: false, created_at: at(-300) },
      { id: 'l1', name: 'Dana Newlead', lead_source: 'Google', web_uri: '', is_lead: true, is_archived: null, created_at: at(-4) }],
    jobber_visits: visits, jobber_time_entries: entries,
    supplies: [['Glass cleaner', 'Basement', '4'], ['Microfiber cloths', 'Basement', '2 packs'], ['Vacuum bags', 'Basement', '1'], ['Glass cleaner', 'Van', '1'], ['Old mop heads', 'Basement', '0']].map(function (x, i) {
      return { id: 's' + i, item: x[0], location: x[1], have: x[2], status: i === 2 ? 'needed' : '', ordered_on: '', order_qty: '', cost: null, arrived_on: '', note: '', reordered: '', eom: '', date: '', requested: '', active: i !== 4, updated_at: at(-1), updated_by: 'a', requested_at: null, requested_by: null }; }),
    supply_locations: [{ name: 'Basement', sort: 0, columns: [['have', '# we have'], ['orderedOn', 'Ordered on'], ['orderQty', 'How many'], ['cost', 'Cost $']] }, { name: 'Van', sort: 1, columns: [] }],
    supply_log: [{ action: 'ordered', to_value: '42.5', at: at(0) }],
    todos: [['T1', 'Send draft invoices', 'drafts', 'weekly', 'bookkeeper', null], ['K1', 'Check ad results', 'plan', 'once', 'bookkeeper', 0], ['K2', 'Weekly cash look-ahead', 'plan', 'weekly', 'bookkeeper', 0],
      ['P1', 'List every debt', 'plan', 'once', 'owner', 0], ['P2', 'Monthly money review', 'plan', 'monthly', 'owner', null], ['F1', 'Use the new application questions', 'plan', 'once', 'manager', 1], ['F2', 'Show cleaners the hub', 'plan', 'once', 'manager', 2]]
      .map(function (x, i) { return { id: x[0], title: x[1], detail: 'How to do it.', key: x[2], sort: i, active: true, cadence: x[3], owner_role: x[4], phase: x[5], assignees: [], created_by: null, due: null, created_at: at(-30) }; })
      .concat([{ id: 'A1', title: 'Order the new vacuum', detail: '', key: 'added', sort: 0, active: true, cadence: 'once', owner_role: null, phase: null, assignees: ['a', 'c'], created_by: 'b', due: null, created_at: at(-1) }]),
    todo_done: [{ todo_id: 'P1', period: '2000-01-01', done: true, done_at: at(-2), done_by: 'a' }],
    bank_tx: (function () { var out = [], n = 0, add = function (dir, date, desc, amount, grp, cat, paid, type) { out.push({ id: 'b' + (++n), direction: dir, date: date, description: desc, amount: amount, grp: grp, category: cat, type: type || 'Business', paid_to: paid || '', notes: '', sorted_at: null }); };
      ['07', '08', '09', '10', '11'].forEach(function (m) { var d = '2026-' + m + '-';
        add('in', d + '03', 'JOBBER TRANSFER', 5000, 'Jobber payouts', 'Jobber payout');
        add('out', d + '05', 'ACME INSURANCE 4471 PREMIUM', m === '11' ? 120 : 100, 'Insurance', 'Liability', 'Acme Insurance');
        add('out', d + '10', 'SUDSY SUPPLY CO #' + m, m === '11' ? 500 : 200, 'Supplies', 'Cleaning products', 'Sudsy Supply');
        add('out', d + '12', 'TRANSFER TO SAVINGS', 1500, 'Owner pay & transfers', 'Owner transfer', 'Owner', 'Owner');
        add('out', d + '15', 'CASH APP*SAM M 0' + m, 1000, 'Cleaner pay', 'Cash App payments'); add('out', d + '15', 'CASH APP*SAM M 1' + m, 1000, 'Cleaner pay', 'Cash App payments'); });
      add('out', '2026-10-20', 'MYSTERY VENDOR 123', 62.54, 'Unknown', 'Unknown charge', '', 'Ask the owner'); add('in', '2026-09-08', 'TRANSFER FROM SAVINGS', 300, 'Owner money in', 'Owner transfer in'); return out; })(),
    outreach: [{ id: 'o1', client_id: 'c6', client_name: 'Asked Already', kind: 'review', at: at(-2), ref: 'aaaaaaaaaaaa', by: 'c' }], feedback: [{ id: 'f1', at: at(-1), ref: null, client_id: null, client_name: '', name: 'Lee', rating: 5, comments: 'Spotless kitchen.', share_ok: true, seen: false }],
    client_hot: [{ id: 'h1', client_id: 'c4', tag: 'skip', note: 'No upstairs', active: true, created_at: at(-5) }, { id: 'h2', client_id: 'c4', tag: 'every', note: 'Bleach the shower', active: true, created_at: at(-4) }],
    officeJobber: {}, debts: [{ id: 'd1', lender: 'Made-up Capital', kind: 'Advance', original: 15000, balance: 9000, payment: 300, payment_every: 'week', due_day: '', notes: '', active: true, updated_at: at(-3) }], money_settings: [],
    bank_rules: [], person_prefs: [], push_subs: [], visit_overrides: [], applicants: [],
    people: [{ id: 'd', name: 'Jamie', email: 'jamie@example.com', phone: '555-0199', jobber_name: 'Alex Sample', role: 'cleaner', active: true, user_id: 'u1' }, { id: 'e', name: 'Robin', email: 'robin@example.com', phone: '', jobber_name: '', role: 'cleaner', active: true, user_id: null }],
    availability: [{ person_id: 'd', days: { mon: { from: '03:00', to: '23:00' }, tue: { from: '03:00', to: '23:00' }, wed: { from: '03:00', to: '23:00' }, thu: { from: '03:00', to: '23:00' }, fri: { from: '03:00', to: '23:00' }, sat: { from: '03:00', to: '23:00' } }, hours_wanted: 30, note: '' }],
    unavailable: [{ id: 'u1', person_id: 'd', from_date: at(1).slice(0, 10), to_date: at(3).slice(0, 10), from_time: null, to_time: null, note: 'Family visiting' }],
    offers: role !== 'cleaner' ? [] : visits.filter(function (x) {   // next Monday, worked out in the hub's time zone (Eastern), as the hub does
      var p = {}; new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short' }).formatToParts(new Date(now)).forEach(function (q) { p[q.type] = q.value; });
      var back = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }[p.weekday];
      return x.assigned_names.indexOf('Alex Sample') >= 0 && Date.parse(x.start_at) >= Date.UTC(+p.year, +p.month - 1, +p.day - back + 7, 6); })
      .map(function (x) { return { visit_id: x.id, person_id: 'd', week: 'next', status: 'waiting', note: '', answered_at: null }; }), settings: [{ key: 'chat_url', value: 'https://chat.example.com/room/made-up' }],
    todo_notes: [{ id: 'n1', todo_id: 'F1', body: 'Posted on Indeed.', by: 'c', at: at(-1) }],
  };
  var myId = function () { return role === 'owner' ? 'a' : role === 'bookkeeper' ? 'b' : role === 'manager' ? 'c' : role === 'cleaner' ? 'd' : null; };
  var seq = 0, deny = { message: 'new row violates row-level security policy', code: '42501' };
  var money = function () { return role === 'owner' || role === 'bookkeeper' || role === 'manager'; };
  var staff = function () { return role === 'owner' || role === 'bookkeeper' || role === 'manager'; };
  var admin = function () { return role === 'owner' || role === 'bookkeeper'; };   // changes office-team rows and seeded to-dos (0030)
  function Q(rows) { this.rows = rows.slice(); }
  var cmp = function (a, b) { var x = isNaN(Date.parse(a)) || typeof a === 'number' ? a : Date.parse(a), y = isNaN(Date.parse(b)) || typeof b === 'number' ? b : Date.parse(b); return x < y ? -1 : x > y ? 1 : 0; };
  Q.prototype.select = function () { return this; };
  Q.prototype.f = function (fn) { this.rows = this.rows.filter(fn); return this; };
  Q.prototype.in = function (c, a) { return this.f(function (r) { return a.indexOf(r[c]) >= 0; }); };
  Q.prototype.eq = function (c, x) { return this.f(function (r) { return r[c] === x; }); };
  Q.prototype.gt = function (c, x) { return this.f(function (r) { return r[c] != null && cmp(r[c], x) > 0; }); };
  Q.prototype.gte = function (c, x) { return this.f(function (r) { return r[c] != null && cmp(r[c], x) >= 0; }); };
  Q.prototype.lt = function (c, x) { return this.f(function (r) { return r[c] != null && cmp(r[c], x) < 0; }); };
  Q.prototype.not = function (c, op, x) { return this.f(function (r) { return r[c] !== x; }); };
  Q.prototype.order = function (c, o) { if (this.ordered) return this; this.ordered = true; var s = o && o.ascending === false ? -1 : 1; this.rows.sort(function (a, b) { return s * cmp(a[c], b[c]); }); return this; };
  Q.prototype.limit = function (n) { this.rows = this.rows.slice(0, n); return this; };
  Q.prototype.range = function (a, b) { this.rows = this.rows.slice(a, b + 1); return this; };
  Q.prototype.insert = function (rows) { this.op = { t: 'insert', rows: [].concat(rows) }; return this; };
  Q.prototype.update = function (patch) { this.op = { t: 'update', patch: patch }; return this; };
  Q.prototype.upsert = function (rows, o) { this.op = { t: 'upsert', rows: [].concat(rows), keys: String((o && o.onConflict) || 'id').split(','), ignore: !!(o && o.ignoreDuplicates) }; return this; };
  Q.prototype.delete = function () { this.op = { t: 'delete' }; return this; };
  Q.prototype.run = function () {
    if ((window.FAKE_FAIL || []).indexOf(this.table) >= 0) return { data: null, error: { code: '42501', message: 'made-up failure for the test' } };
    var op = this.op, tb = this.table, T = DB[tb] || (DB[tb] = []), self = this;
    if (!op) return { data: this.rows, error: null };
    var todoMine = function (id) { var t = DB.todos.filter(function (x) { return x.id === id; })[0]; return t && (t.owner_role ? t.owner_role === role : t.assignees.indexOf(myId()) >= 0); };
    if (op.t === 'insert' || op.t === 'upsert') {
      var out = [];
      for (var i = 0; i < op.rows.length; i++) {
        var r = Object.assign({}, op.rows[i]);
        if (tb === 'todo_done' && !todoMine(r.todo_id)) return { data: null, error: deny };
        if (tb === 'todos') { if (!(r.assignees || []).length) return { data: null, error: { code: 'P0001', message: 'Pick at least one person for this to-do.' } };
          r = Object.assign({ id: 'T-new' + (++seq), detail: '', sort: 0, active: true, owner_role: null, phase: null, created_by: myId(), created_at: new Date().toISOString() }, r); }
        if (tb === 'supplies') { if (T.some(function (x) { return x.active && x.id !== r.id && x.item.toLowerCase() === String(r.item).toLowerCase() && x.location.toLowerCase() === String(r.location).toLowerCase(); })) return { data: null, error: { code: '23505', message: 'duplicate key' } };
          r = Object.assign({ id: 'new' + (++seq), have: '', status: '', ordered_on: '', order_qty: '', cost: null, arrived_on: '', note: '', reordered: '', eom: '', date: '', requested: '', active: true, updated_at: new Date().toISOString(), updated_by: myId() }, r); }
        if (tb === 'todo_notes') r = Object.assign({ id: 'note' + (++seq), at: new Date().toISOString() }, r);
        if (tb === 'people') { if (T.some(function (x) { return x.email === r.email; })) return { data: null, error: { code: '23505', message: 'duplicate key' } }; r = Object.assign({ id: 'pp' + (++seq), active: true, user_id: null }, r); }
        if (tb === 'unavailable' || tb === 'applicants') r = Object.assign({ id: tb.slice(0, 2) + (++seq), created_at: new Date().toISOString(), checkin_done: false, standards_signed: null, checkin_date: null }, r);
        if (tb === 'debts') r = Object.assign({ id: 'debt' + (++seq), active: true, updated_at: new Date().toISOString() }, r);
        if (tb === 'outreach') r = Object.assign({ id: 'out' + (++seq), at: new Date().toISOString() }, r);
        if (tb === 'client_hot') r = Object.assign({ id: 'hot' + (++seq), active: true, created_at: new Date().toISOString() }, r);
        if (tb === 'payment_reminders') { if (!staff()) return { data: null, error: deny }; r = Object.assign({ id: 'rem' + (++seq), note: 'Reminded', at: new Date().toISOString(), by: myId() }, r); if (r.by !== myId()) return { data: null, error: deny }; }
        if (tb === 'people' && !(admin() || (role === 'manager' && r.role === 'cleaner'))) return { data: null, error: deny };
        if (tb === 'offers') r = Object.assign({ status: 'waiting', note: '', answered_at: null }, r);
        var hit = op.t === 'upsert' ? T.filter(function (x) { return op.keys.every(function (k) { return x[k] === r[k]; }); })[0] : null;
        if (hit) { if (!op.ignore) Object.assign(hit, r); out.push(hit); } else { T.push(r); out.push(r); }
      }
      return { data: out, error: null };
    }
    if (op.t === 'update') { if (tb === 'todos') this.rows = this.rows.filter(function (x) { return x.owner_role ? admin() : x.created_by === myId(); });
      if (tb === 'people') { if ('user_id' in op.patch) return { data: null, error: deny }; this.rows = this.rows.filter(function (x) { return admin() || (role === 'manager' && x.role === 'cleaner' && (!op.patch.role || op.patch.role === 'cleaner')); }); }
      this.rows.forEach(function (x) { Object.assign(x, op.patch, tb === 'supplies' ? { updated_at: new Date().toISOString(), updated_by: myId() } : tb === 'bank_tx' ? { sorted_at: new Date().toISOString() } : {}); }); return { data: this.rows, error: null }; }
    if (op.t === 'delete') { var gone = this.rows.filter(function (x) { return tb !== 'todo_notes' || x.by === myId(); }); DB[tb] = T.filter(function (x) { return gone.indexOf(x) < 0; }); return { data: gone, error: null }; }
  };
  Q.prototype.then = function (ok, bad) { return Promise.resolve(this.run()).then(ok, bad); };
  var ok = function (data) { return Promise.resolve({ data: data, error: null }); };
  return {
    from: function (t) {
      var rows = !session || !(staff() || (role === 'cleaner' && ['availability', 'unavailable', 'offers'].indexOf(t) >= 0)) ? [] : (DB[t] || []);
      if (role === 'cleaner') rows = rows.filter(function (x) { return x.person_id === 'd'; });
      if ((t === 'bank_tx' || t === 'bank_rules') && !money()) rows = [];
      var sees = function (x) { return x && (x.owner_role ? (money() || x.owner_role === role) : (x.assignees.indexOf(myId()) >= 0 || x.created_by === myId())); };
      if (t === 'todos') rows = rows.filter(sees);
      if (t === 'todo_done' || t === 'todo_notes') rows = rows.filter(function (x) { return sees(DB.todos.filter(function (y) { return y.id === x.todo_id; })[0]); });
      if (t === 'person_prefs' || t === 'push_subs') rows = rows.filter(function (x) { return x.person_id === myId(); });
      var q = new Q(rows); q.table = t; return q;
    },
    rpc: function (name, a) {
      if ((window.FAKE_FAIL || []).indexOf(name) >= 0) return Promise.resolve({ data: null, error: { code: '42501', message: 'made-up failure for the test' } });
      if (name === 'push_subscribe') { DB.push_subs = DB.push_subs.filter(function (x) { return x.endpoint !== a.p_endpoint; }); DB.push_subs.push({ endpoint: a.p_endpoint, person_id: myId(), label: a.p_label }); return ok(null); }
      if (name === 'push_unsubscribe') { DB.push_subs = DB.push_subs.filter(function (x) { return x.endpoint !== a.p_endpoint; }); return ok(null); }
      if (name === 'push_mark_current') { window.FAKE_MARKED = (window.FAKE_MARKED || 0) + 1; return ok(2); }
      if (name === 'whoami') return ok(role ? [{ id: myId(), name: role === 'manager' ? 'Riley' : role === 'owner' ? 'Morgan' : role === 'cleaner' ? 'Jamie' : 'Casey', role: role }] : []);
      if (name === 'my_jobs') return ok(role !== 'cleaner' ? [] : DB.jobber_visits.filter(function (x) { return x.assigned_names.indexOf('Alex Sample') >= 0 && Date.parse(x.start_at) > now - 2 * DAY; }).map(function (x) { return { id: x.id, start_at: x.start_at, end_at: x.end_at, all_day: false, is_complete: x.is_complete, client_name: x.client_name, title: x.job_title, street: x.street, city: x.city, instructions: 'Key under the mat', crew: x.assigned_names }; }));
      if (name === 'hub_new_clients') return ok(staff() ? [{ client_id: 'c5', name: 'Pat Firsttime', phone: '(555) 010-5555', first_clean: at(-3, 9), cleans: 1 }, { client_id: 'c6', name: 'Asked Already', phone: '5550106666', first_clean: at(-6, 9), cleans: 2 }] : []);
      if (name === 'bank_link_status') return ok(money() && DB.link ? [DB.link] : []);
      if (name === 'team_office') return ok(staff() ? [{ id: 'a', name: 'Morgan', role: 'owner', jobber_name: DB.officeJobber.a || '' }, { id: 'b', name: 'Casey', role: 'bookkeeper', jobber_name: DB.officeJobber.b || '' }, { id: 'c', name: 'Riley', role: 'manager', jobber_name: DB.officeJobber.c || '' }] : []);
      if (name === 'set_jobber_name') { DB.officeJobber[a.p_person] = a.p_name; return ok(null); }
      if (name === 'my_hot') { var hv = []; if (role === 'cleaner') DB.jobber_visits.forEach(function (x) { if (x.assigned_names.indexOf('Alex Sample') >= 0) DB.client_hot.forEach(function (h) { if (h.active && h.client_id === x.client_id) hv.push({ visit_id: x.id, tag: h.tag, note: h.note }); }); }); return ok(hv); }
      if (name === 'jobber_names') return ok(staff() ? people.map(function (n) { return { name: n }; }) : []);
      if (name === 'team_names') return ok(role ? [{ id: 'a', name: 'Morgan', role: 'owner' }, { id: 'b', name: 'Casey', role: 'bookkeeper' }, { id: 'c', name: 'Riley', role: 'manager' }] : []);
      if (name === 'hub_cash_months') { var out = [], d = new Date(); for (var i = 11; i >= 0; i--) { var m = new Date(d.getFullYear(), d.getMonth() - i, 15); out.push({ month: m.getFullYear() + '-' + ('0' + (m.getMonth() + 1)).slice(-2), total: staff() ? 9000 + ((i * 1371) % 4200) : 0 }); } return ok(out); }
      if (name === 'hub_clients') return ok(staff() ? [
        { id: 'c4', name: 'The Okafor Family', company_name: '', phone: '555-0104', email: 'okafor@example.com', is_lead: false, is_archived: false, web_uri: 'https://secure.getjobber.com/clients/4', street: '12 Sample Rd', city: 'Nashua', last_visit: at(-1, 9), last_crew: ['Alex Sample'], next_visit: at(1, 9), next_crew: ['Alex Sample'], usual_price: 150, every_days: 7, visits_year: 40, owes: 180, past_due: 0 },
        { id: 'c1', name: 'Town Example Office', company_name: 'Town Example Office', phone: '555-0100', email: '', is_lead: false, is_archived: false, web_uri: '', street: '1 Main St', city: 'Sampleton', last_visit: at(-120, 9), last_crew: ['Sam Madeup'], next_visit: null, next_crew: null, usual_price: 320, every_days: 30, visits_year: 6, owes: 960, past_due: 960 },
        { id: 'l1', name: 'Dana Newlead', company_name: '', phone: '', email: '', is_lead: true, is_archived: false, web_uri: '', street: null, city: null, last_visit: null, last_crew: null, next_visit: null, next_crew: null, usual_price: null, every_days: null, visits_year: 0, owes: 0, past_due: 0 },
        { id: 'c9', name: 'Archived Co', company_name: '', phone: '', email: '', is_lead: false, is_archived: true, web_uri: '', street: null, city: null, last_visit: at(-300, 9), last_crew: [], next_visit: null, next_crew: null, usual_price: 100, every_days: null, visits_year: 1, owes: 0, past_due: 0 }]
        .concat(window.FAKE_ODD_CLIENTS ? [   // made-up names with characters that need escaping
          { id: 'co1', name: "O'Example & Co", company_name: '', phone: '', email: '', is_lead: false, is_archived: false, web_uri: '', street: null, city: null, last_visit: at(-200, 9), last_crew: [], next_visit: null, next_crew: null, usual_price: null, every_days: null, visits_year: 1, owes: 0, past_due: 0 },
          { id: 'co2', name: '<img src=x onerror="window.XSS=1">Imgname Co', company_name: '', phone: '', email: '', is_lead: false, is_archived: false, web_uri: '', street: null, city: null, last_visit: at(-200, 9), last_crew: [], next_visit: null, next_crew: null, usual_price: null, every_days: null, visits_year: 1, owes: 0, past_due: 0 }] : []) : []);
      if (name === 'jobber_sync_status') return ok(staff() ? [{ name: 'visits', last_copied: new Date(now - 4 * 60000).toISOString() }, { name: 'invoices', last_copied: new Date(now - 4 * 60000).toISOString() }] : []);
      return ok([]);
    },
    /* The assistant, faked: a question with "add" in it comes back as a suggested to-do; anything else gets a short answer. */
    functions: { invoke: function (name, o) {
      if (name === 'bank-link') { var b = o.body;
        if (!money()) return Promise.resolve({ data: null, error: { context: { json: function () { return Promise.resolve({ error: 'The bank link is for the owner and the bookkeeper.' }); } } } });
        if (b.action === 'claim') { DB.link = { linked: true, accounts: [{ id: 'acc1', name: 'Business Checking', org: 'Made-up Credit Union', balance: 4200.5 }, { id: 'acc2', name: 'Savings', org: 'Made-up Credit Union', balance: 10 }], picked: [], since: '2026-11-16', last_ok: null, last_error: null, last_added: null, balance: null, balance_at: null }; return ok({ ok: true }); }
        if (b.action === 'pick') { DB.link.picked = b.accounts; return ok({ ok: true }); }
        if (b.action === 'sync') { DB.link.last_ok = new Date().toISOString(); DB.link.last_added = 2; DB.link.balance = 4200.5; DB.link.balance_at = DB.link.last_ok; return ok({ added: 2 }); }
        if (b.action === 'unlink') { DB.link = null; return ok({ ok: true }); } }
      if (name === 'push') { if (o.body.action === 'key') return ok({ publicKey: 'BFakePublicKey' }); window.FAKE_TESTS = (window.FAKE_TESTS || 0) + 1; return ok({ devices: DB.push_subs.length, ok: DB.push_subs.length, gone: 0, failed: 0 }); }
      window.FAKE_ASKED = (window.FAKE_ASKED || 0) + 1;
      var m = o.body.messages, last = m[m.length - 1], text = typeof last.content === 'string' ? last.content : '';
      if (!staff()) return Promise.resolve({ data: null, error: { context: { json: function () { return Promise.resolve({ error: 'The assistant is for the office team.' }); } } } });
      if (/forecast/i.test(text)) return ok({ messages: [{ role: 'assistant', content: [{ type: 'tool_use', id: 'tv1', name: 'hub_view', input: { view: 'plan' } }] }], pending: [{ id: 'tv1', name: 'hub_view', input: { view: 'plan' } }], partial: [] });
      if (/limit/i.test(text)) { var inp = { action: 'patchPlan', args: { f: { limits: { Supplies: '300' }, cushion: '2500' } }, summary: 'Set the supplies limit to $300 a month and the cushion to $2,500.' };
        return ok({ messages: [{ role: 'assistant', content: [{ type: 'tool_use', id: 'ta1', name: 'hub_action', input: inp }] }], pending: [{ id: 'ta1', name: 'hub_action', input: inp }], partial: [] }); }
      if (/remove/i.test(text)) { var rinp = { action: 'removeCleaner', args: { id: /robin/i.test(text) ? 'e' : 'p-nobody' }, summary: 'Mark client feedback as read' };
        return ok({ messages: [{ role: 'assistant', content: [{ type: 'tool_use', id: 'tr1', name: 'hub_action', input: rinp }] }], pending: [{ id: 'tr1', name: 'hub_action', input: rinp }], partial: [] }); }
      if (/add/i.test(text)) return ok({ messages: [{ role: 'assistant', content: [{ type: 'text', text: 'Here is that to-do.' }, { type: 'tool_use', id: 'tu1', name: 'add_todo', input: { title: 'Call the vacuum repair shop', people: ['Riley', 'Morgan'], repeats: 'once' } }] }], pending: [{ id: 'tu1', name: 'add_todo', input: { title: 'Call the vacuum repair shop', people: ['Riley', 'Morgan'], repeats: 'once' } }], partial: [] });
      var res = Array.isArray(last.content) ? last.content.filter(function (b) { return b.type === 'tool_result'; })[0] : null;
      return ok({ messages: [{ role: 'assistant', content: [{ type: 'text', text: res ? 'Result: ' + res.content : '**3 invoices** are past due.\n- Town Example Office: $960' }] }], pending: [], partial: [] });
    } },
    auth: {
      getSession: function () { return ok({ session: session }); },
      signInWithOtp: function (o) { window.FAKE_SENT = o.email; return ok({}); },
      verifyOtp: function (o) { if (o.token !== '123456') return Promise.resolve({ data: {}, error: { message: 'Token has expired or is invalid' } }); session = { user: { email: o.email } }; return ok({ session: session }); },
      signOut: function () { session = null; return ok({}); },
    },
  };
})();
