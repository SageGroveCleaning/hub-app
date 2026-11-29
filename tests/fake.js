/* A stand-in for the database, for checking the page with made-up data. Never used on the live page. */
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
  var invoices = [inv(2050, 'past_due', 'Town Example Office', 'c1', 640, 640, -48), inv(2061, 'past_due', 'Town Example Office', 'c1', 320, 320, -20), inv(2070, 'past_due', 'River Sample Orthodontics', 'c2', 410, 410, -9),
    inv(2110, 'awaiting_payment', 'Birch Hill Realty', 'c3', 275, 275, 6), inv(2111, 'sent_not_due', 'The Okafor Family', 'c4', 180, 180, 10), inv(2120, 'draft', 'Maple Street Dental', 'c5', 210, 210, 14), inv(2121, 'draft', 'Rosa Madeup', 'c6', 145, 145, 14),
    inv(2030, 'paid', 'Client 3', 'c7', 200, 40, -60)];
  for (var k = 2101; k <= 2105; k++) invoices.push(inv(k, 'paid', 'x', 'c9', 200, 0, -1));
  var visits = [], entries = [], v = 0;
  var addVisit = function (days, hour, client, crew, done, clocked, lateMin) {
    var id = 'v' + (++v), te = [];
    if (clocked) crew.forEach(function (name, ix) { var eid = 't' + id + ix; te.push(eid); var s = new Date(new Date(at(days, hour)).getTime() + (lateMin || 0) * 60000);
      entries.push({ id: eid, start_at: s.toISOString(), end_at: done ? new Date(s.getTime() + 2.5 * H).toISOString() : null, seconds: done ? 9000 : 0, approved: days < -2, ticking: !done, user_name: name, job_number: 300 + v }); });
    visits.push({ id: id, title: '', start_at: at(days, hour), end_at: new Date(new Date(at(days, hour)).getTime() + 2.5 * H).toISOString(), all_day: false, is_complete: !!done, client_name: client, job_number: 300 + v, job_title: 'Recurring clean', job_web_uri: 'https://secure.getjobber.com/work_orders/' + (300 + v), assigned_names: crew, time_entry_ids: te });
  };
  for (var d = -9; d <= 7; d++) { if (((new Date(now + d * DAY)).getDay()) === 0) continue;
    addVisit(d, 9, 'The Okafor Family', [people[0]], d < 0, d < 0, d === -2 ? 25 : 0); addVisit(d, 12, 'Maple Street Dental', [people[1], people[2]], d < 0, d < 0 && d !== -3, 4);
    if (d % 2 === 0) addVisit(d, 15, 'Birch Hill Realty', d === 3 ? [] : [people[2]], d < 0, d < 0, 0); }
  var DB = {
    jobber_payments: pay, jobber_invoices: invoices,
    jobber_jobs: [{ job_number: 310, title: 'Recurring clean', status: 'requires_invoicing', client_name: 'Rosa Madeup', completed_at: null, end_at: at(400), done_uninvoiced_total: 290, done_uninvoiced_visits: 2, web_uri: 'https://secure.getjobber.com/work_orders/310' },
      { job_number: 288, title: 'Move-out clean', status: 'archived', client_name: 'Client 2', completed_at: at(-90), end_at: at(-90), done_uninvoiced_total: 120, done_uninvoiced_visits: 1, web_uri: '' }],
    jobber_requests: [{ title: 'Weekly office clean', status: 'new', client_name: 'Pine Road Vet', contact_name: '', source: 'Website', created_at: at(-1), web_uri: 'https://secure.getjobber.com/requests/1' }, { title: 'Old one', status: 'converted', client_name: 'Client 1', created_at: at(-30), web_uri: '' }],
    jobber_quotes: [{ quote_number: '88', title: 'Deep clean', status: 'awaiting_response', client_name: 'Pine Road Vet', sent_at: at(-2), created_at: at(-3), web_uri: 'https://secure.getjobber.com/quotes/88' }],
    jobber_clients: [{ id: 'c1', name: 'Town Example Office', email: 'office@example.com', phone: '555-0100', web_uri: 'https://secure.getjobber.com/clients/1', is_lead: false, is_archived: false, created_at: at(-400) },
      { id: 'c2', name: 'River Sample Orthodontics', email: '', phone: '555-0101', web_uri: '', is_lead: false, is_archived: false, created_at: at(-300) },
      { id: 'l1', name: 'Dana Newlead', lead_source: 'Google', web_uri: '', is_lead: true, is_archived: null, created_at: at(-4) }],
    jobber_visits: visits, jobber_time_entries: entries,
  };
  var money = function () { return role === 'owner' || role === 'bookkeeper'; };
  var staff = function () { return role === 'owner' || role === 'bookkeeper' || role === 'manager'; };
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
  Q.prototype.order = function (c, o) { var s = o && o.ascending === false ? -1 : 1; this.rows.sort(function (a, b) { return s * cmp(a[c], b[c]); }); return this; };
  Q.prototype.limit = function (n) { this.rows = this.rows.slice(0, n); return this; };
  Q.prototype.then = function (ok, bad) { return Promise.resolve({ data: this.rows, error: null }).then(ok, bad); };
  var ok = function (data) { return Promise.resolve({ data: data, error: null }); };
  return {
    from: function (t) { if (!session) return new Q([]); if (t === 'jobber_payments' && !money()) return new Q([]); return new Q(staff() ? (DB[t] || []) : []); },
    rpc: function (name) {
      if (name === 'whoami') return ok(role ? [{ id: 'me', name: role === 'manager' ? 'Riley' : role === 'owner' ? 'Morgan' : 'Casey', role: role }] : []);
      if (name === 'team_names') return ok(role ? [{ id: 'a', name: 'Morgan', role: 'owner' }, { id: 'b', name: 'Casey', role: 'bookkeeper' }, { id: 'c', name: 'Riley', role: 'manager' }] : []);
      if (name === 'hub_cash_months') { var out = [], d = new Date(); for (var i = 11; i >= 0; i--) { var m = new Date(d.getFullYear(), d.getMonth() - i, 15); out.push({ month: m.getFullYear() + '-' + ('0' + (m.getMonth() + 1)).slice(-2), total: money() ? 9000 + ((i * 1371) % 4200) : 0 }); } return ok(out); }
      if (name === 'jobber_sync_status') return ok(staff() ? [{ name: 'visits', last_copied: new Date(now - 4 * 60000).toISOString() }, { name: 'invoices', last_copied: new Date(now - 4 * 60000).toISOString() }] : []);
      return ok([]);
    },
    auth: {
      getSession: function () { return ok({ session: session }); },
      signInWithOtp: function (o) { window.FAKE_SENT = o.email; return ok({}); },
      verifyOtp: function (o) { if (o.token !== '123456') return Promise.resolve({ data: {}, error: { message: 'Token has expired or is invalid' } }); session = { user: { email: o.email } }; return ok({ session: session }); },
      signOut: function () { session = null; return ok({}); },
    },
  };
})();
