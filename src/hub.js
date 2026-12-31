/* Sage Grove Hub: sign-in and data.
   This file holds no data and no secrets. The address and key below only let the page ask;
   the database decides what each signed-in person may read. */
(function () {
  'use strict';
  var CFG = {
    url: 'https://gshpvmuwjpgzmxjqiewp.supabase.co',
    key: 'sb_publishable_fVMD-KLmh2KqUX6t446dCQ_-SAspNaR',
    tz: 'America/New_York',
    version: '__APP_VERSION__',
    graceMin: 10,
    answerBy: 'Thursday at 6 PM',   // when the office would like job offers answered by
    showArrivals: true,  // first clock-in against the visit's start time. Information for the office, not a score sent to anyone.
  };
  /* Every request has a time limit, so a hung connection shows an error instead of an endless spinner.
     Server functions get longer: an A.I.V.A. answer can take more time than a database read. */
  function timedFetch(input, init) {
    init = init || {};
    var url = String((input && input.url) || input), ms = window.HUB_TIMEOUT_MS || (/\/functions\/v1\//.test(url) ? 150000 : 20000);
    var ctl = new AbortController(), why = function () { try { return new DOMException('No answer from the hub after ' + Math.round(ms / 1000) + ' seconds. Check your connection and try again.', 'TimeoutError'); } catch (x) { var e = new Error('No answer from the hub. Check your connection and try again.'); e.name = 'TimeoutError'; return e; } };
    var t = setTimeout(function () { ctl.abort(why()); }, ms);
    if (init.signal) { if (init.signal.aborted) ctl.abort(init.signal.reason); else init.signal.addEventListener('abort', function () { ctl.abort(init.signal.reason); }, { once: true }); }
    var done = function () { clearTimeout(t); };
    return fetch(input, Object.assign({}, init, { signal: ctl.signal })).then(function (r) { done(); return r; }, function (e) { done(); throw (ctl.signal.aborted && ctl.signal.reason) || e; });
  }
  window.HUBNET = { timedFetch: timedFetch };   // for tests/check.js
  var sb = window.HUBFAKE || window.supabase.createClient(CFG.url, CFG.key, { global: { fetch: timedFetch }, auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'sg-hub-auth' } });
  var DAY = 864e5;

  /* ---------- dates, always in the business's time zone ---------- */
  function parts(d, opts) { var o = {}; new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: CFG.tz }, opts)).formatToParts(d).forEach(function (p) { o[p.type] = p.value; }); return o; }
  function ymd(d) { var p = parts(d, { year: 'numeric', month: '2-digit', day: '2-digit' }); return p.year + '-' + p.month + '-' + p.day; }
  function clock(d) { return new Intl.DateTimeFormat('en-US', { timeZone: CFG.tz, hour: 'numeric', minute: '2-digit', hour12: true }).format(d); }
  function dayLabel(d) { return new Intl.DateTimeFormat('en-US', { timeZone: CFG.tz, weekday: 'long', month: 'short', day: 'numeric' }).format(d); }
  /* How far the zone is from UTC at that moment, in ms (negative in the Americas). */
  function offsetAt(d) {
    var p = parts(d, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(d.getTime() / 1000) * 1000;
  }
  /* Midnight at the start of a yyyy-MM-dd day in the business's zone. Right across daylight-saving changes. */
  function localMidnight(s) {
    var a = s.split('-').map(Number), utc = Date.UTC(a[0], a[1] - 1, a[2]);
    var guess = new Date(utc - offsetAt(new Date(utc + 12 * 36e5)));
    return new Date(utc - offsetAt(guess));
  }
  function addDays(d, n) { var a = ymd(d).split('-').map(Number), x = new Date(Date.UTC(a[0], a[1] - 1, a[2] + n)); return localMidnight(x.toISOString().slice(0, 10)); }
  function startOfPayWeek(d) { var wd = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[parts(d, { weekday: 'short' }).weekday]; return addDays(d, -wd); }   // payroll runs Sunday to Saturday
  function startOfWeek(d) { var wd = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[parts(d, { weekday: 'short' }).weekday]; return addDays(d, -(wd - 1)); }
  function num(x) { return Number(x) || 0; }
  function round(x) { return Math.round(num(x) * 100) / 100; }
  function time(v) { var d = v ? new Date(v) : null; return d && !isNaN(d) ? d.getTime() : 0; }
  function pastDate(v) { return v && time(v) && time(v) <= Date.now() ? v : ''; }

  /* ---------- Jobber payments: what kind, and when it should reach the bank ---------- */
  function method(t) {
    t = String(t || '');
    if (/CreditCard|Card/i.test(t)) return 'Card';
    if (/ACH/i.test(t)) return 'Bank transfer';
    if (/Cash/i.test(t)) return 'Cash';
    if (/Check/i.test(t)) return 'Check';
    if (/Venmo/i.test(t)) return 'Venmo';
    if (/Refund/i.test(t)) return 'Refund';
    return 'Other';
  }
  function viaJobber(t) { return /^JobberPayments/i.test(String(t || '')); }
  function bankClosed(d) {
    var w = d.getUTCDay(), m = d.getUTCMonth() + 1, day = d.getUTCDate(), y = d.getUTCFullYear();
    if (w === 0 || w === 6) return true;
    var nth = Math.ceil(day / 7), lastWeek = day + 7 > new Date(Date.UTC(y, m, 0)).getUTCDate();
    var fixed = function (mm, dd) { return m === mm && (day === dd || (day === dd + 1 && w === 1) || (day === dd - 1 && w === 5)); };
    if (fixed(1, 1) || (m === 12 && day === 31 && w === 5) || fixed(6, 19) || fixed(7, 4) || fixed(11, 11) || fixed(12, 25)) return true;
    if (w === 1 && ((m === 1 && nth === 3) || (m === 2 && nth === 3) || (m === 5 && lastWeek) || (m === 9 && nth === 1) || (m === 10 && nth === 2))) return true;
    return w === 4 && m === 11 && nth === 4;
  }
  function bankDay(iso, n) { var d = new Date(iso + 'T12:00:00Z'); while (n > 0) { d = new Date(d.getTime() + DAY); if (!bankClosed(d)) n--; } return d.toISOString().slice(0, 10); }
  /* An ESTIMATE: Jobber says payouts take 2 to 4 business days, so cards count as 2 and bank transfers as 4. Before Jobber's fees. */
  function bankSection(recent, rows, now) {
    var today = ymd(now);
    var eta = function (date, m) { return date ? bankDay(ymd(new Date(date)), m === 'Bank transfer' ? 4 : 2) : ''; };
    var groups = {};
    recent.forEach(function (p) {
      if (!p.jp) { p.state = p.refund ? '' : 'hand'; return; }
      p.eta = eta(p.date, p.method);
      p.state = p.eta > today ? 'way' : 'bank';
      if (p.state !== 'way') return;
      var g = groups[p.eta] = groups[p.eta] || { date: p.eta, amount: 0, n: 0, items: [] };
      g.amount += p.amount; g.n++;
      g.items.push({ client: p.client || '', amount: round(p.amount), method: p.method, invoice: p.invoice || '', paid: ymd(new Date(p.date)) });
    });
    var upcoming = Object.keys(groups).sort().map(function (k) { groups[k].amount = round(groups[k].amount); return groups[k]; }).filter(function (g) { return g.amount > 0.005; });
    var weekStart = ymd(startOfWeek(now)), monthStart = today.slice(0, 8) + '01', week = 0, month = 0;
    rows.forEach(function (p) {
      if (!viaJobber(p.record_type)) return;
      var e = eta(p.entry_date, method(p.record_type));
      if (!e || e > today) return;
      var a = (p.adjustment_type === 'REFUND' ? -1 : 1) * num(p.amount);
      if (e >= monthStart) month += a;
      if (e >= weekStart) week += a;
    });
    var weekAgo = ymd(addDays(now, -7));
    var hand = recent.filter(function (p) { return p.state === 'hand' && ymd(new Date(p.date)) >= weekAgo; });
    return { estimate: true, onWay: round(upcoming.reduce(function (s, g) { return s + g.amount; }, 0)), upcoming: upcoming,
      landedWeek: round(week), landedMonth: round(month), hand: { n: hand.length, t: round(hand.reduce(function (s, p) { return s + p.amount; }, 0)) } };
  }

  /* ---------- schedule, arrivals, hours ---------- */
  function arrivals(v, entries, now) {
    var crew = v.assigned_names || [];
    if (!CFG.showArrivals || v.all_day || !v.start_at || !crew.length) return [];
    var start = time(v.start_at), day = ymd(new Date(v.start_at)), on = v.time_entry_ids || [];
    return crew.map(function (name) {
      var ins = entries.filter(function (e) { return e.user_name === name && on.indexOf(e.id) >= 0; });
      if (!ins.length) ins = entries.filter(function (e) { return e.user_name === name && v.job_number != null && e.job_number === v.job_number && ymd(new Date(e.start_at)) === day; });
      if (ins.length) {
        var mins = Math.round((Math.min.apply(null, ins.map(function (e) { return time(e.start_at); })) - start) / 60000);
        return { name: name, minutesLate: Math.max(0, mins), status: mins > CFG.graceMin ? 'late' : 'on_time' };
      }
      return { name: name, minutesLate: null, status: now.getTime() > start + CFG.graceMin * 60000 ? 'no_clockin' : 'upcoming' };
    });
  }
  function scheduleSection(visits, entries, now) {
    var todayKey = ymd(now);
    var items = visits.filter(function (v) { return v.start_at; }).map(function (v) {
      var end = v.end_at ? new Date(v.end_at) : null;
      return { day: ymd(new Date(v.start_at)), time: v.all_day ? 'Any time' : clock(new Date(v.start_at)), endTime: (!v.all_day && end) ? clock(end) : '',
        start: v.start_at, cid: v.client_id || '', client: v.client_name || '', title: v.title || v.job_title || '', num: v.job_number, url: v.job_web_uri || '',
        crew: (v.assigned_names || []).filter(String), done: !!v.is_complete, arrivals: arrivals(v, entries, now), late: !!(!v.is_complete && end && end < now) };
    }).sort(function (a, b) { return time(a.start) - time(b.start); });
    var upcoming = items.filter(function (i) { return i.day >= todayKey; }), byDay = {};
    upcoming.forEach(function (i) { (byDay[i.day] = byDay[i.day] || []).push(i); });
    var out = { ok: true, today: byDay[todayKey] || [], late: items.filter(function (i) { return i.late && i.day < todayKey; }),
      pastVisits: items.filter(function (i) { return i.day < todayKey; }),
      days: Object.keys(byDay).sort().map(function (k) { return { date: k, label: k === todayKey ? 'Today' : dayLabel(new Date(localMidnight(k).getTime() + 12 * 36e5)), visits: byDay[k] }; }),
      weekCount: upcoming.length, truncated: false, grace: CFG.graceMin };
    var per = {};
    out.pastVisits.concat(out.today).forEach(function (v) { (v.arrivals || []).forEach(function (a) {
      if (a.status === 'upcoming') return;
      var p = per[a.name] = per[a.name] || { name: a.name, visits: 0, onTime: 0, late: 0, noClockIn: 0, lateMinutes: 0, worst: null };
      p.visits++;
      if (a.status === 'on_time') p.onTime++;
      if (a.status === 'no_clockin') p.noClockIn++;
      if (a.status === 'late') { p.late++; p.lateMinutes += a.minutesLate; if (!p.worst || a.minutesLate > p.worst.minutes) p.worst = { minutes: a.minutesLate, client: v.client, day: v.day }; }
    }); });
    out.arrivals = Object.keys(per).map(function (k) { var p = per[k]; return { name: p.name, visits: p.visits, onTime: p.onTime, late: p.late, noClockIn: p.noClockIn, avgLate: p.late ? Math.round(p.lateMinutes / p.late) : 0, worst: p.worst }; })
      .sort(function (a, b) { return b.late - a.late || b.noClockIn - a.noClockIn || a.name.localeCompare(b.name); });
    return out;
  }
  /* Hours from Jobber time sheets by pay week (Sunday to Saturday). Each person carries their week day by day, with each job and its hours. */
  function hoursSection(entries, now, jobs) {
    jobs = jobs || {};
    var thisSun = startOfPayWeek(now), lastSun = addDays(thisSun, -7), nextSun = addDays(thisSun, 7);
    var secs = function (e) { return e.seconds ? num(e.seconds) : (e.start_at ? Math.max(0, ((e.end_at ? time(e.end_at) : now.getTime()) - time(e.start_at)) / 1000) : 0); };
    var hrs = function (sec) { return Math.round(sec / 36) / 100; };
    var sum = function (from, to) {
      var per = {}, days = [0, 1, 2, 3, 4, 5, 6].map(function (i) { return ymd(addDays(from, i)); });
      entries.filter(function (e) { var t = time(e.start_at); return t >= from.getTime() && t < to.getTime(); }).forEach(function (e) {
        var name = e.user_name || 'Unassigned', p = per[name] = per[name] || { name: name, seconds: 0, entries: 0, unapproved: 0, byDay: {} };
        var sec = secs(e), day = ymd(new Date(e.start_at)), j = jobs[e.job_number] || {};
        p.seconds += sec; p.entries++; if (!e.approved) p.unapproved++;
        (p.byDay[day] = p.byDay[day] || []).push({ client: j.client || (e.job_number ? 'Job #' + e.job_number : 'No job'), job: j.title || '', hours: hrs(sec), from: e.start_at, to: e.end_at || null, running: !!e.ticking, approved: !!e.approved, start: time(e.start_at) });
      });
      return Object.keys(per).map(function (k) { var p = per[k];
        return { name: p.name, hours: hrs(p.seconds), entries: p.entries, unapproved: p.unapproved,
          days: days.map(function (d) { var list = (p.byDay[d] || []).sort(function (a, b) { return a.start - b.start; }); list.forEach(function (x) { delete x.start; });
            return { day: d, hours: Math.round(list.reduce(function (s, x) { return s + x.hours; }, 0) * 100) / 100, jobs: list }; }) };
      }).sort(function (a, b) { return b.hours - a.hours; });
    };
    var last = sum(lastSun, thisSun), cur = sum(thisSun, nextSun), total = function (a) { return Math.round(a.reduce(function (s, p) { return s + p.hours; }, 0) * 100) / 100; }, inNow = {};
    entries.filter(function (e) { return e.ticking; }).forEach(function (e) { if (e.user_name) inNow[e.user_name] = 1; });
    return { ok: true, lastWeek: { from: ymd(lastSun), to: ymd(addDays(lastSun, 6)), people: last, total: total(last), unapproved: last.reduce(function (s, p) { return s + p.unapproved; }, 0) },
      thisWeek: { from: ymd(thisSun), to: ymd(addDays(thisSun, 6)), people: cur, total: total(cur) }, clockedIn: Object.keys(inNow) };
  }

  /* ---------- who owes ---------- */
  function collectSection(open, contacts, now, reminders, team) {
    var by = {}, info = {};
    contacts.forEach(function (c) { info[c.id] = c; });
    open.filter(function (i) { return ['past_due', 'awaiting_payment', 'sent_not_due'].indexOf(i.status) >= 0 && num(i.balance) > 0.005; }).forEach(function (i) {
      var key = String(i.client_id || i.client_name || 'unknown'), c0 = info[i.client_id] || {};
      var c = by[key] = by[key] || { key: key, name: String(i.client_name || c0.name || 'Client'), email: String(c0.email || ''), phone: String(c0.phone || ''), url: String(c0.web_uri || ''),
        total: 0, pastDue: 0, notDue: 0, oldest: 0, n: 0, buckets: [0, 0, 0, 0, 0], invoices: [], lastContact: null };
      var late = i.status === 'past_due', days = late && time(i.due_date) ? Math.max(0, Math.floor((now.getTime() - time(i.due_date)) / DAY)) : 0, bal = num(i.balance);
      c.total += bal; c.n++;
      if (late) { c.pastDue += bal; c.oldest = Math.max(c.oldest, days); c.buckets[days <= 30 ? 1 : days <= 60 ? 2 : days <= 90 ? 3 : 4] += bal; }
      else { c.notDue += bal; c.buckets[0] += bal; }
      c.invoices.push({ num: i.invoice_number, amount: round(bal), due: i.due_date, daysLate: late ? days : null, url: String(i.web_uri || '') });
    });
    // the newest "I reminded them" note per client (newest first from the database)
    var names = {}; (team || []).forEach(function (p) { names[p.id] = p.name; });
    (reminders || []).forEach(function (r) { var c = by[r.client_key]; if (c && !c.lastContact) c.lastContact = { at: r.at, by: names[r.by] || 'Someone', note: r.note || 'Reminded' }; });
    var clients = Object.keys(by).map(function (k) { var c = by[k]; c.total = round(c.total); c.pastDue = round(c.pastDue); c.notDue = round(c.notDue); c.buckets = c.buckets.map(round);
      c.invoices.sort(function (a, b) { return (b.daysLate || 0) - (a.daysLate || 0); }); c.invoices = c.invoices.slice(0, 40); return c; })
      .sort(function (a, b) { return b.pastDue - a.pastDue || b.total - a.total; });
    var tot = function (f) { return round(clients.reduce(function (s, c) { return s + f(c); }, 0)); };
    return { clients: clients.slice(0, 150), total: tot(function (c) { return c.total; }), pastDue: tot(function (c) { return c.pastDue; }),
      buckets: [0, 1, 2, 3, 4].map(function (i) { return tot(function (c) { return c.buckets[i]; }); }) };
  }

  /* Owner, bookkeeper and manager see the books: bank spending, pay, debts, the plan. Cleaners don't. */
  function seesMoney(r) { return r === 'owner' || r === 'bookkeeper' || r === 'manager'; }

  /* ---------- one read of everything the page shows ---------- */
  function ask(q, what) { return q.then(function (r) { if (r.error) throw new Error((what || 'The hub') + ' didn\'t load: ' + r.error.message); return r.data || []; }); }
  /* Only who you are and the team list are needed to draw the hub. Anything else that fails is listed in a note instead of blanking every tab. */
  var WARN = [];
  function soft(q, what, fallback) {
    return ask(q, what).catch(function (e) { WARN.push(what); if (window.console) console.warn(e && e.message); return fallback === undefined ? [] : fallback; });
  }
  function warnings() { return WARN.filter(function (w, i, a) { return a.indexOf(w) === i; }); }
  function buildData() {
    return ask(sb.rpc('whoami'), 'Your account').then(function (w) {
      if (w[0] && w[0].role === 'cleaner') { ME = w[0]; TEAM = [w[0]]; return cleanerData(w[0], new Date()); }
      return staffData();
    });
  }
  function staffData() {
    WARN = [];
    var now = new Date(), today0 = localMidnight(ymd(now)), paySun = startOfPayWeek(now);
    var iso = function (d) { return d.toISOString(); };
    return Promise.all([
      ask(sb.rpc('whoami'), 'Your account'),
      ask(sb.rpc('team_names'), 'The team list'),
      soft(sb.rpc('hub_cash_months', { p_months: 12 }), 'Money in'),
      soft(sb.from('jobber_payments').select('id,record_type,adjustment_type,amount,entry_date,invoice_id,invoice_number,client_name').in('adjustment_type', ['PAYMENT', 'DEPOSIT', 'REFUND']).gte('entry_date', iso(new Date(now.getTime() - 50 * DAY))).order('entry_date', { ascending: false }).limit(1000), 'Payments'),
      soft(sb.from('jobber_invoices').select('id,invoice_number,status,client_id,client_name,issued_date,due_date,total,balance,created_at,web_uri').in('status', ['past_due', 'awaiting_payment', 'sent_not_due', 'draft']).limit(1000), 'Invoices'),
      soft(sb.from('jobber_invoices').select('id,invoice_number,status,client_id,client_name,issued_date,due_date,total,balance,created_at,web_uri').eq('status', 'paid').gt('balance', 0.005).limit(200), 'Invoices'),
      soft(sb.from('jobber_jobs').select('job_number,title,status,client_name,completed_at,end_at,done_uninvoiced_total,done_uninvoiced_visits,web_uri').gt('done_uninvoiced_total', 0.005).limit(500), 'Jobs'),
      soft(sb.from('jobber_requests').select('title,status,client_name,contact_name,source,created_at,web_uri').limit(200), 'Requests'),
      soft(sb.from('jobber_quotes').select('quote_number,title,status,client_name,sent_at,created_at,web_uri').in('status', ['awaiting_response', 'changes_requested', 'draft']).limit(200), 'Quotes'),
      soft(sb.from('jobber_clients').select('name,lead_source,created_at,web_uri').eq('is_lead', true).not('is_archived', 'is', true).gte('created_at', iso(new Date(now.getTime() - 60 * DAY))).limit(100), 'Leads'),
      soft(sb.from('jobber_visits').select('id,title,start_at,end_at,all_day,is_complete,client_id,client_name,job_number,job_title,job_web_uri,assigned_names,time_entry_ids').gte('start_at', iso(addDays(today0, -7))).lt('start_at', iso(addDays(today0, 8))).order('start_at').limit(1000), 'The schedule'),
      soft(sb.from('jobber_time_entries').select('id,start_at,end_at,seconds,approved,ticking,user_name,job_number').gte('start_at', iso(addDays(paySun, -7))).lt('start_at', iso(addDays(paySun, 7))).limit(2000), 'Time entries'),
      soft(sb.rpc('jobber_sync_status'), 'The Jobber status'),
      soft(sb.from('supplies').select('*').eq('active', true).order('item').limit(3000), 'Supplies'),
      soft(sb.from('supply_locations').select('*').order('sort'), 'Supply locations'),
      soft(sb.from('supply_log').select('to_value').eq('action', 'ordered').gte('at', iso(localMidnight(ymd(now).slice(0, 8) + '01'))).limit(1000), 'Supply orders'),
      soft(sb.from('todos').select('*').eq('active', true).order('sort').limit(500), 'To-dos'),
      soft(sb.from('todo_done').select('todo_id,period,done,done_at,done_by').in('period', todoPeriods(now)).limit(2000), 'To-dos'),
      soft(sb.from('todo_notes').select('id,todo_id,by,at').order('at', { ascending: false }).limit(5000), 'To-do notes'),
      soft(sb.from('person_prefs').select('notify,seen,push').limit(1), 'Your settings'),
      soft(sb.from('settings').select('key,value').in('key', ['chat_url']), 'Settings'),
    ].concat(teamQueries(now))).then(function (r) {
      var me = r[0][0], team = r[1], months = r[2], pay = r[3], open = r[4], paidBal = r[5], jobs = r[6], reqs = r[7], quotes = r[8], leads = r[9], visits = r[10], entries = r[11], sync = r[12];
      ME = me || null; TEAM = team;
      if (!me) { var e = new Error('not-on-list'); e.code = 'not-on-list'; throw e; }
      var recentRows = pay.filter(function (p) { return time(p.entry_date) >= now.getTime() - 21 * DAY; });
      var invIds = recentRows.map(function (p) { return p.invoice_id; }).filter(Boolean).filter(function (x, i, a) { return a.indexOf(x) === i; }).slice(0, 150);
      var jobNums = entries.map(function (e) { return e.job_number; }).filter(function (x, i, a) { return x != null && a.indexOf(x) === i; }).slice(0, 300);
      var clientIds = open.map(function (i) { return i.client_id; }).filter(Boolean).filter(function (x, i, a) { return a.indexOf(x) === i; }).slice(0, 150);
      var remindKeys = open.map(function (i) { return String(i.client_id || i.client_name || 'unknown'); }).filter(function (x, i, a) { return a.indexOf(x) === i; }).slice(0, 150);
      return Promise.all([
        invIds.length ? soft(sb.from('jobber_invoices').select('id,subject,job_title,web_uri').in('id', invIds), 'Invoices') : [],
        clientIds.length ? soft(sb.from('jobber_clients').select('id,name,email,phone,web_uri').in('id', clientIds), 'Clients') : [],
        open.concat(paidBal).length ? soft(sb.from('jobber_visits').select('invoice_id,start_at,assigned_names').in('invoice_id', open.concat(paidBal).map(function (i) { return i.id; }).slice(0, 200)).order('start_at').limit(1000), 'Visits') : [],
        jobNums.length ? soft(sb.from('jobber_jobs').select('job_number,title,client_name').in('job_number', jobNums).limit(300), 'Jobs') : [],
        seesMoney(me.role) ? sb.from('money_watch').select('at,data').limit(1).then(function (q) { return q.data || []; }, function () { return []; }) : [],
        remindKeys.length ? sb.from('payment_reminders').select('client_key,note,at,by').in('client_key', remindKeys).order('at', { ascending: false }).limit(1000).then(function (q) { return q.data || []; }, function () { return []; }) : [],
      ]).then(function (x) {
        var jobInfo = {}; x[3].forEach(function (j) { jobInfo[j.job_number] = { client: j.client_name || '', title: j.title || '' }; });
        var served = {}; x[2].forEach(function (v) { (served[v.invoice_id] = served[v.invoice_id] || []).push(v); });
        var invInfo = {}; x[0].forEach(function (i) { invInfo[i.id] = i; });
        var recent = recentRows.map(function (p) { var i = invInfo[p.invoice_id] || {}, refund = p.adjustment_type === 'REFUND';
          return { date: p.entry_date, amount: (refund ? -1 : 1) * num(p.amount), refund: refund, method: method(p.record_type), jp: viaJobber(p.record_type),
            client: p.client_name || '', invoice: p.invoice_number || '', what: i.subject || i.job_title || '', url: i.web_uri || '' }; }).slice(0, 40);
        var money = seesMoney(me.role);
        var bank = money ? bankSection(recent, pay, now) : null;
        var last30 = pay.filter(function (p) { return time(p.entry_date) >= now.getTime() - 30 * DAY; }).reduce(function (s, p) { return s + (p.adjustment_type === 'REFUND' ? -1 : 1) * num(p.amount); }, 0);
        var mlist = months.map(function (m) { return { m: m.month, t: round(m.total) }; }), nM = mlist.length;
        var grp = function (rows, f) { return { n: rows.length, t: round(rows.reduce(function (s, x) { return s + num(x[f]); }, 0)) }; };
        var invItem = function (i) { var sv = served[i.id] || []; return { visits: sv.map(function (v) { return { day: ymd(new Date(v.start_at)), crew: (v.assigned_names || []).filter(String) }; }), num: i.invoice_number, client: i.client_name, amount: num(i.balance) || num(i.total), due: i.due_date, issued: i.issued_date, created: i.created_at, url: i.web_uri || '',
          daysLate: (i.status === 'past_due' && time(i.due_date)) ? Math.max(0, Math.floor((now.getTime() - time(i.due_date)) / DAY)) : null }; };
        var pastDue = open.filter(function (i) { return i.status === 'past_due'; }), awaiting = open.filter(function (i) { return i.status === 'awaiting_payment' || i.status === 'sent_not_due'; }), drafts = open.filter(function (i) { return i.status === 'draft'; });
        var live = jobs.filter(function (j) { return j.status !== 'archived'; }).map(function (j) { return { num: j.job_number, title: j.title, client: j.client_name, amount: num(j.done_uninvoiced_total), visits: num(j.done_uninvoiced_visits),
          lastDate: pastDate(j.completed_at) || pastDate(j.end_at) || '', status: j.status, url: j.web_uri || '' }; }).sort(function (a, b) { return b.amount - a.amount; });
        var archived = jobs.filter(function (j) { return j.status === 'archived'; }).reduce(function (s, j) { return s + num(j.done_uninvoiced_total); }, 0);
        var byNew = function (a, b) { return time(b.created) - time(a.created); };
        var lastSync = {}; sync.forEach(function (s) { lastSync[s.name] = s.last_copied; });
        var newest = sync.map(function (s) { return s.last_copied; }).filter(Boolean).sort().pop();
        var keeper = team.filter(function (p) { return p.role === 'bookkeeper'; })[0];
        var D = {
          loadWarnings: warnings(),
          updated: newest || now.toISOString(), built: CFG.version, version: CFG.version, url: '', lastSync: lastSync,
          me: { name: me.name, role: me.role, money: seesMoney(me.role), bookkeeper: me.role === 'bookkeeper', owner: me.role === 'owner', bookkeeperName: keeper ? keeper.name : '' },
          cash: money ? { thisMonth: nM ? mlist[nM - 1].t : 0, lastMonth: nM > 1 ? mlist[nM - 2].t : 0, last30: round(last30), months: mlist, recent: recent, bank: bank } : { hidden: true, months: [], recent: [], bank: null },
          owed: { pastDue: Object.assign(grp(pastDue, 'balance'), { list: pastDue.map(invItem).sort(function (a, b) { return b.daysLate - a.daysLate; }) }),
            awaiting: Object.assign(grp(awaiting, 'balance'), { list: awaiting.map(invItem) }),
            paidWithBalance: Object.assign(grp(paidBal, 'balance'), { list: paidBal.map(invItem) }) },
          unbilled: { drafts: Object.assign(grp(drafts, 'total'), { list: drafts.map(invItem) }),
            jobs: { n: live.length, t: round(live.reduce(function (s, j) { return s + j.amount; }, 0)), list: live.slice(0, 80), ready: true }, archivedJobsTotal: round(archived) },
          inquiries: {
            requests: reqs.filter(function (q) { return ['converted', 'archived', 'completed'].indexOf(q.status) < 0; }).map(function (q) { return { title: q.title, client: q.client_name || q.contact_name, status: q.status, created: q.created_at, source: q.source, url: q.web_uri || '' }; }).sort(byNew),
            quotes: quotes.map(function (q) { return { num: q.quote_number, title: q.title, client: q.client_name, status: q.status, sent: q.sent_at, created: q.created_at, url: q.web_uri || '' }; }).sort(byNew),
            leads: leads.map(function (c) { return { name: c.name, source: c.lead_source, created: c.created_at, url: c.web_uri || '' }; }).sort(byNew).slice(0, 20) },
          schedule: scheduleSection(visits, entries, now), hours: hoursSection(entries, now, jobInfo), collect: collectSection(open, x[1], now, x[5], team),
          hiring: { summary: null, links: {} }, email: {}, expenses: {}, books: null, jobHours: null,
          supplies: suppliesSection(r[13], r[14], r[15], team), todos: null, plan: null,
          links: [{ group: 'Jobber', label: 'Jobber', url: 'https://secure.getjobber.com/', note: 'Schedule, clients, invoices' },
            { group: 'Hiring', label: 'Indeed for Employers', url: 'https://employers.indeed.com/', note: 'Job posts and candidates' },
            { group: 'Google', label: 'Gmail', url: 'https://mail.google.com/', note: '' },
            { group: 'Google', label: 'Calendar', url: 'https://calendar.google.com/', note: '' }],
        };
        var td = todosSection(r[16], r[17], r[18], me, team, now);
        D.todos = td.mine; D.plan = td.plan;
        PREFS = r[19][0] || { notify: {}, seen: [], push: {} };
        r[20].forEach(function (x) { if (x.key === 'chat_url' && /^https:\/\//.test(String(x.value))) D.chatUrl = String(x.value); });
        D.hot = {}; r[29].forEach(function (h) { (D.hot[h.client_id] = D.hot[h.client_id] || []).push({ id: h.id, tag: h.tag, note: h.note }); });
        D.watch = x[4] && x[4][0] ? Object.assign({ at: x[4][0].at }, x[4][0].data) : null;
        LAST = D;
        D.team = teamSection(r[21], r[22], r[23], r[24], r[25], r[26], r[27], team, now, r[28]);
        D.notices = noticesSection(D, td.all, r[18], me, team, now);
        return D;
      });
    });
  }

  /* ---------- supplies ---------- */
  var ME = null, TEAM = [], LAST = null;
  var SUP_DEFAULT = [['have', '# we have'], ['orderedOn', 'Ordered on'], ['orderQty', 'How many'], ['cost', 'Cost $'], ['reordered', 'Re-ordered?'], ['eom', 'EOM total']];
  var SUP_COL = { item: 'item', have: 'have', orderedOn: 'ordered_on', orderQty: 'order_qty', cost: 'cost', arrivedOn: 'arrived_on', reordered: 'reordered', eom: 'eom', date: 'date', requested: 'requested', note: 'note' };
  function suppliesSection(rows, locs, log, team) {
    var names = {}; team.forEach(function (p) { names[p.id] = p.name; });
    var items = rows.map(function (r) { return { id: r.id, item: r.item, location: r.location || 'Main stock', have: r.have || '', status: r.status || '', low: r.status === 'needed',
      reqAt: r.requested_at || '', reqBy: names[r.requested_by] || '', orderedOn: r.ordered_on || '', orderQty: r.order_qty || '', cost: r.cost == null ? null : round(r.cost), arrivedOn: r.arrived_on || '',
      note: r.note || '', at: r.updated_at || '', by: names[r.updated_by] || '', reordered: r.reordered || '', eom: r.eom || '', date: r.date || '', requested: r.requested || '' }; });
    var order = locs.map(function (l) { return l.name; }), cols = {}; locs.forEach(function (l) { cols[l.name] = l.columns; });
    var locations = items.map(function (x) { return x.location; }).filter(function (v, i, a) { return a.indexOf(v) === i; })
      .sort(function (a, b) { var x = order.indexOf(a), y = order.indexOf(b); return (x < 0 ? 999 : x) - (y < 0 ? 999 : y) || a.localeCompare(b); });
    var layouts = {}; locations.forEach(function (l) { layouts[l] = (cols[l] && cols[l].length) ? cols[l] : SUP_DEFAULT; });
    var need = items.filter(function (x) { return x.status === 'needed'; }).length;
    return { items: items, locations: locations, layouts: layouts, need: need, low: need, ordered: items.filter(function (x) { return x.status === 'ordered'; }).length,
      spentMonth: round(log.reduce(function (s, l) { return s + num(l.to_value); }, 0)) };
  }
  function clean(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max); }
  function cost(v) {
    if (v === '' || v == null) return null;
    var n = Math.round(Number(String(v).replace(/[$,\s]/g, '')) * 100) / 100;
    if (isNaN(n) || n < 0 || n > 100000) throw new Error('The cost needs to be a dollar amount, or leave it blank.');
    return n;
  }
  /* A date as someone types it: "11/20", "11/20/26", "today" or yyyy-MM-dd becomes yyyy-MM-dd. Anything else is kept as typed. */
  function typedDay(v) {
    v = String(v == null ? '' : v).trim();
    if (!v) return '';
    if (/^today$/i.test(v)) return ymd(new Date());
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    var m = /^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2}|\d{4}))?$/.exec(v);
    if (!m || +m[1] < 1 || +m[1] > 12 || +m[2] < 1 || +m[2] > 31) return clean(v, 30);
    return (m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : ymd(new Date()).slice(0, 4)) + '-' + ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2);
  }
  /* A save that didn't happen says why in plain words. */
  function saved(r, gone, dupe) {
    if (r.error) {
      if (r.error.code === '23505') throw new Error(dupe || 'That\'s already on the list.');
      if (r.error.code === '42501' || /row-level security/i.test(r.error.message)) throw new Error('You don\'t have access to change that.');
      if (r.error.code === 'P0001') throw new Error(r.error.message);
      if (r.error.code === '23514') throw new Error('That\'s too long for this box. Shorten it and try again.');
      throw new Error('That didn\'t save: ' + r.error.message);
    }
    if (gone && (!r.data || !r.data.length)) throw new Error(gone);
    return r.data;
  }
  var GONE = 'That item isn\'t on the list any more.';
  function supUpdate(id, patch) { return sb.from('supplies').update(patch).eq('id', String(id)).eq('active', true).select('id,item,location').then(function (r) { return saved(r, GONE, 'That name is already listed at this location.'); }); }
  function fresh() { return buildData().then(function (d) { return JSON.stringify(d); }); }
  var SUPPLY = {
    saveSupply: function (form) {
      form = form || {};
      var item = clean(form.item, 80), location = clean(form.location, 60);
      if (!item) throw new Error('Add the item\'s name.');
      if (!location) throw new Error('Say where it\'s kept.');
      var row = { item: item, location: location, have: clean(form.have, 40), note: clean(form.note, 300) };
      if (form.full) { row.ordered_on = clean(form.orderedOn, 30); row.order_qty = clean(form.orderQty, 30); row.cost = cost(form.cost); row.arrived_on = clean(form.arrivedOn, 30);
        row.reordered = clean(form.reordered, 30); row.eom = clean(form.eom, 30); row.date = clean(form.date, 30); row.requested = clean(form.requested, 40); }
      var dupe = '"' + item + '" is already listed at ' + location + '. Open it to change the count.';
      var go = form.id ? sb.from('supplies').update(row).eq('id', String(form.id)).select('id').then(function (r) { return saved(r, GONE, dupe); })
        : sb.from('supplies').insert(row).select('id').then(function (r) { return saved(r, '', dupe); });
      return go.then(function () { return sb.from('supply_locations').upsert({ name: location }, { onConflict: 'name', ignoreDuplicates: true }); }).then(fresh);
    },
    setSupplyHave: function (id, have) { return supUpdate(id, { have: clean(have, 40) }).then(fresh); },
    setSupplyOrder: function (id, step, form) {
      form = form || {};
      if (['need', 'ordered', 'arrived', 'clear'].indexOf(step) < 0) throw new Error('Unknown step.');
      var on = /^\d{4}-\d{2}-\d{2}$/.test(String(form.on || '').trim()) ? String(form.on).trim() : ymd(new Date()), have = clean(form.have, 40), patch;
      if (step === 'need') patch = { status: 'needed', requested_at: new Date().toISOString(), requested_by: ME && ME.id, requested: ((ME && ME.name) || 'Someone') + ', ' + new Intl.DateTimeFormat('en-US', { timeZone: CFG.tz, month: 'short', day: 'numeric' }).format(new Date()) };
      if (step === 'ordered') patch = { status: 'ordered', ordered_on: on, order_qty: clean(form.qty, 30), cost: cost(form.cost), arrived_on: '' };
      if (step === 'arrived') { patch = { status: '', arrived_on: on }; if (have) patch.have = have; }
      if (step === 'clear') patch = { status: '' };
      return supUpdate(id, patch).then(fresh);
    },
    setSupplyCell: function (id, field, value) {
      if (!SUP_COL[field]) throw new Error('That column can\'t be changed here.');
      var v = field === 'cost' ? cost(value) : ['orderedOn', 'arrivedOn', 'date'].indexOf(field) >= 0 ? typedDay(value) : clean(value, field === 'item' ? 80 : field === 'note' ? 300 : 40);
      if (field === 'item' && !v) throw new Error('A product needs a name. Open it and use Remove to take it off the list.');
      var patch = {}; patch[SUP_COL[field]] = v;
      return supUpdate(id, patch).then(function () { return JSON.stringify({ id: String(id), field: field, value: v }); });
    },
    addSupplyLocation: function (name, copyFrom) {
      name = clean(name, 60); copyFrom = String(copyFrom || '').trim();
      if (!name) throw new Error('Name the location.');
      if (!copyFrom) throw new Error('Pick a list to start from.');
      return Promise.all([sb.from('supplies').select('item,location').eq('active', true).limit(3000), sb.from('supply_locations').select('*')]).then(function (r) {
        var rows = saved(r[0]) || [], locs = saved(r[1]) || [];
        if (rows.some(function (x) { return x.location.toLowerCase() === name.toLowerCase(); })) throw new Error(name + ' is already a location.');
        var src = rows.filter(function (x) { return x.location === copyFrom; });
        if (!src.length) throw new Error('Nothing is listed at ' + copyFrom + ' to copy.');
        var from = locs.filter(function (l) { return l.name === copyFrom; })[0];
        return sb.from('supply_locations').upsert({ name: name, columns: (from && from.columns) || SUP_DEFAULT, sort: locs.length }, { onConflict: 'name' })
          .then(function (x) { saved(x); return sb.from('supplies').insert(src.map(function (i) { return { item: i.item, location: name }; })); }).then(function (x) { saved(x); });
      }).then(fresh);
    },
    removeSupply: function (id) { return supUpdate(id, { active: false }).then(fresh); },
  };

  /* ---------- to-dos: weekly items reset on Monday, monthly on the 1st, one-time items stay done ---------- */
  var ONCE = '2000-01-01';
  function period(cadence, now) { return cadence === 'monthly' ? ymd(now).slice(0, 8) + '01' : cadence === 'once' ? ONCE : ymd(startOfWeek(now)); }
  function prevPeriod(cadence, now) { return cadence === 'monthly' ? ymd(addDays(localMidnight(period('monthly', now)), -1)).slice(0, 8) + '01' : cadence === 'once' ? '' : ymd(addDays(startOfWeek(now), -7)); }
  function todoPeriods(now) { return [period('weekly', now), prevPeriod('weekly', now), period('monthly', now), prevPeriod('monthly', now), ONCE]; }
  function todosSection(todos, done, notes, me, team, now) {
    var state = {}, counts = {}, names = {}, today = ymd(now);
    team.forEach(function (p) { names[p.id] = p.name; });
    done.forEach(function (d) { state[d.period + '|' + d.todo_id] = d; });
    notes.forEach(function (n) { counts[n.todo_id] = (counts[n.todo_id] || 0) + 1; });
    var all = todos.map(function (t) { var s = state[period(t.cadence, now) + '|' + t.id], p = state[prevPeriod(t.cadence, now) + '|' + t.id], who = t.assignees || [], isDone = !!(s && s.done);
      return { id: t.id, title: t.title, detail: t.detail || '', key: t.key || '', cadence: t.cadence, owner: t.owner_role || '', phase: t.phase, done: isDone, doneAt: isDone ? s.done_at : '', doneBy: isDone ? names[s.done_by] || '' : '',
        lastDone: !!(p && p.done), notes: counts[t.id] || 0, added: !t.owner_role, due: t.due || '', late: !!(t.due && !isDone && t.due < today), people: who.map(function (id) { return { id: id, name: names[id] || 'Someone' }; }),
        shared: who.length > 1, mine: t.owner_role ? t.owner_role === me.role : who.indexOf(me.id) >= 0, byMe: !t.owner_role && t.created_by === me.id, by: names[t.created_by] || '', createdAt: t.created_at || '' }; });
    // A one-time item that was added by someone drops off the list a week after it's done.
    var old = function (x) { return x.added && x.cadence === 'once' && x.done && time(x.doneAt) < now.getTime() - 7 * DAY; };
    var rank = function (x) { return (x.done ? 'z' : 'a') + (x.due || '9999') + String(9e15 - time(x.createdAt)); };
    var byRank = function (a, b) { return rank(a) < rank(b) ? -1 : 1; };
    var mine = all.filter(function (x) { return x.mine && x.added && !old(x); }).sort(byRank).concat(all.filter(function (x) { return x.mine && !x.added; }));
    var asked = all.filter(function (x) { return x.byMe && !x.mine && !old(x); }).sort(byRank), weekly = mine.filter(function (x) { return x.cadence === 'weekly'; });
    var out = { week: period('weekly', now), items: mine, asked: asked, done: mine.filter(function (x) { return x.done; }).length, total: mine.length, lastWeekDone: weekly.filter(function (x) { return x.lastDone; }).length, weekly: weekly.length,
      team: team.filter(function (p) { return p.role !== 'cleaner'; }).map(function (p) { return { id: p.id, name: p.name }; }), meId: me.id };
    // Plan progress per person, for the office team (the database only hands them everyone's seeded items).
    var plan = null;
    if (seesMoney(me.role)) {
      plan = ['owner', 'manager', 'bookkeeper'].map(function (role) {
        var items = all.filter(function (x) { return x.owner === role && x.key === 'plan'; }), who = team.filter(function (p) { return p.role === role; })[0], ph = {};
        items.forEach(function (x) { var k = x.phase == null ? 'Habits' : 'Phase ' + x.phase, g = ph[k] = ph[k] || { label: k, done: 0, total: 0 }; g.total++; if (x.done) g.done++; });
        return { role: role, name: who ? who.name : role, done: items.filter(function (x) { return x.done; }).length, total: items.length, phases: Object.keys(ph).sort().map(function (k) { return ph[k]; }) };
      }).filter(function (g) { return g.total; });
    }
    return { mine: out, plan: plan, all: all };
  }

  /* ---------- notices: what the bell shows. Each person picks which kinds they want. ---------- */
  var PREFS = { notify: {}, seen: [], push: {} };
  var NOTICE_KINDS = [['todo_new', 'To-dos given to you'], ['todo_note', 'Notes on your to-dos'], ['todo_due', 'To-dos due or late'], ['pastdue', 'Invoices past due'], ['notdone', 'Visits not marked done'],
    ['drafts', 'Draft invoices waiting'], ['unbilled', 'Finished work not invoiced'], ['inquiry', 'New requests'], ['supplies', 'Supplies to order'], ['sync', 'Jobber copy stopped'], ['hours_week', 'Last week\'s hours (Mondays)'],
    ['limits', 'Spending limits (80% and over)', 0, 1], ['cash_low', 'Checking running low', 0, 1], ['money_week', 'Monday money check', 0, 1],
    ['clash', 'Schedule clashes', 1], ['offers', 'Job offers declined or with a conflict', 1], ['checkin', '30-day check-ins due', 1]];   // a 1 third marks kinds that show in the bell only, not as phone notifications yet; a 1 fourth marks money kinds, for the owner and the bookkeeper
  function kindsFor(role) { return NOTICE_KINDS.filter(function (k) { return !k[3] || seesMoney(role); }); }
  function noticesSection(D, todos, notes, me, team, now) {
    var names = {}, byId = {}, N = [], today = ymd(now), usd2 = function (n) { return '$' + num(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
    team.forEach(function (p) { names[p.id] = p.name; }); todos.forEach(function (t) { byId[t.id] = t; });
    var add = function (kind, key, title, text, go, at) { N.push({ kind: kind, key: key, title: title, text: text || '', go: go || null, at: at || '' }); };
    todos.filter(function (t) { return t.mine && t.added && !t.byMe && !t.done; }).forEach(function (t) { add('todo_new', 'todo:' + t.id, (t.by || 'Someone') + ' gave you a to-do', t.title, { todo: t.id }, t.createdAt); });
    notes.filter(function (n) { var t = byId[n.todo_id]; return t && (t.mine || t.byMe) && n.by !== me.id && time(n.at) > now.getTime() - 14 * DAY; }).slice(0, 20)
      .forEach(function (n) { add('todo_note', 'note:' + n.id, (names[n.by] || 'Someone') + ' left a note', byId[n.todo_id].title, { note: n.todo_id }, n.at); });
    todos.filter(function (t) { return t.mine && t.due && !t.done && t.due <= today; }).forEach(function (t) { add('todo_due', 'due:' + t.id + ':' + t.due, t.due < today ? 'A to-do is late' : 'A to-do is due today', t.title, { todo: t.id }); });
    var o = D.owed, u = D.unbilled, s = D.schedule;
    if (o.pastDue.n) add('pastdue', 'pastdue:' + o.pastDue.n, plur(o.pastDue.n, 'invoice') + ' past due', usd2(o.pastDue.t) + ' in all.', { tab: 'money', seg: 'owed' });
    var nd = (s.late || []).length + (s.today || []).filter(function (v) { return v.late; }).length;
    if (nd) add('notdone', 'notdone:' + nd + ':' + today, plur(nd, 'visit') + ' not marked done', 'Finished visits still open in Jobber.', { tab: 'schedule', seg: 'visits' });
    var oldDrafts = u.drafts.list.filter(function (i) { return i.created && now.getTime() - time(i.created) > 3 * DAY; }).length;
    if (oldDrafts) add('drafts', 'drafts:' + oldDrafts, plur(oldDrafts, 'draft invoice') + ' waiting over 3 days', usd2(u.drafts.t) + ' in drafts.', { tab: 'money', seg: 'todo' });
    if (u.jobs.n) add('unbilled', 'unbilled:' + u.jobs.n, plur(u.jobs.n, 'job') + ' with finished work not invoiced', usd2(u.jobs.t) + ' to bill.', { tab: 'money', seg: 'todo' });
    D.inquiries.requests.filter(function (q) { return ['new', 'needs_approval', 'overdue'].indexOf(q.status) >= 0; }).slice(0, 10)
      .forEach(function (q) { add('inquiry', 'req:' + q.created + ':' + q.title, 'New request', [q.client, q.title].filter(Boolean).join(': '), { tab: 'more', seg: 'leads' }, q.created); });
    if (D.supplies.need) add('supplies', 'sup:' + D.supplies.need, plur(D.supplies.need, 'supply item') + ' to order', '', { tab: 'supplies' });
    var hw = D.hours && D.hours.lastWeek;   // Monday: last pay week's hours, for payroll
    if (hw && hw.people.length && parts(now, { weekday: 'short' }).weekday === 'Mon')
      add('hours_week', 'hours:' + hw.from, 'Last week\'s hours: ' + hw.total.toFixed(2), shortDay(hw.from) + ' to ' + shortDay(hw.to) + '. ' + hw.people.map(function (p) { return p.name.split(' ')[0] + ' ' + p.hours.toFixed(2); }).join(', ') + '.' + (hw.unapproved ? ' ' + hw.unapproved + (hw.unapproved === 1 ? ' entry' : ' entries') + ' not approved.' : ''), { tab: 'schedule', seg: 'hours' });
    var W = D.watch, wfresh = W && now.getTime() - time(W.at) < 3 * DAY, m0 = function (n) { return (n < 0 ? '-$' : '$') + Math.round(Math.abs(num(n))).toLocaleString('en-US'); };
    if (wfresh && seesMoney(me.role)) {
      if (W.known && W.dip && W.dip.d <= ymd(addDays(now, 14))) add('cash_low', 'cashlow:' + W.dip.d, 'Checking may drop below ' + m0(W.cushion), 'Around ' + shortDay(W.dip.d) + ', to about ' + m0(W.dip.amount) + '. See what would help on Money, Plan.', { tab: 'money', seg: 'plan' });
      if (W.covered && W.month === today.slice(0, 7)) (W.limits || []).filter(function (l) { return l.status === 'over' || l.status === 'near'; }).forEach(function (l) {
        add('limits', 'limit:' + l.key + ':' + W.month + (l.status === 'over' ? ':100' : ':80'), l.name + (l.status === 'over' ? ' is over this month\'s limit' : ' is at ' + Math.floor(l.spent / l.limit * 100) + '% of this month\'s limit'),
          m0(l.spent) + ' of ' + m0(l.limit) + '. ' + (l.status === 'over' ? 'Over by ' + m0(l.spent - l.limit) + '.' : m0(l.limit - l.spent) + ' left for the rest of the month.'), { tab: 'money', seg: 'plan' }); });
      if (W.known && W.safe != null && parts(now, { weekday: 'short' }).weekday === 'Mon') add('money_week', 'moneyweek:' + today, 'Safe to take this week: ' + m0(W.safe), 'Lowest in the next 30 days: ' + m0(W.low30.amount) + ' on ' + shortDay(W.low30.d) + '.' + (W.nextPay ? ' Cleaner pay ' + shortDay(W.nextPay.d) + ': about ' + m0(W.nextPay.amount) + '.' : ''), { tab: 'money', seg: 'plan' });
    }
    var T = D.team;
    if (T) {
      T.conflicts.filter(function (c) { return !c.ok; }).slice(0, 10).forEach(function (c) { add('clash', 'clash:' + c.visitId + ':' + c.personId, c.name + ' ' + c.why[0], c.client + ', ' + c.when, { tab: 'more', seg: 'team' }); });
      T.offers.rows.filter(function (r) { return r.status === 'declined' || r.status === 'conflict'; }).forEach(function (r) { add('offers', 'offer:' + r.visitId + ':' + r.personId + ':' + r.status, r.name + (r.status === 'declined' ? ' declined a job' : ' reported a conflict'), r.client + ', ' + r.when + (r.note ? ': ' + r.note : ''), { tab: 'more', seg: 'team' }); });
      T.applicants.filter(function (a) { return a.checkinDue; }).forEach(function (a) { add('checkin', 'checkin:' + a.id, '30-day check-in with ' + a.name, 'Due ' + shortDay(a.checkinDate), { tab: 'more', seg: 'hiring' }); });
    }
    if (now.getTime() - time(D.updated) > 90 * 60000) add('sync', 'sync:' + today, 'The Jobber copy may have stopped', 'The numbers here could be out of date.', null);
    var off = PREFS.notify || {}, seen = PREFS.seen || [];
    var items = N.filter(function (n) { return off[n.kind] !== false; }).map(function (n) { n.seen = seen.indexOf(n.key) >= 0; return n; });
    return { items: items, unseen: items.filter(function (n) { return !n.seen; }).length, kinds: kindsFor(me.role).map(function (k) { return { kind: k[0], label: k[1], on: off[k[0]] !== false }; }) };
  }
  function savePrefs(patch) {
    var row = Object.assign({ person_id: ME && ME.id, notify: PREFS.notify || {}, seen: PREFS.seen || [], push: PREFS.push || {} }, patch);
    return sb.from('person_prefs').upsert(row, { onConflict: 'person_id' }).select('person_id').then(function (r) { saved(r); PREFS = { notify: row.notify, seen: row.seen, push: row.push }; });
  }
  var NOTICE = {
    setNotify: function (kind, on) {
      if (!NOTICE_KINDS.some(function (k) { return k[0] === kind; })) throw new Error('Unknown kind of notice.');
      var n = Object.assign({}, PREFS.notify || {}); if (on) delete n[kind]; else n[kind] = false;
      return savePrefs({ notify: n }).then(fresh);
    },
    seeNotices: function (keys) {
      var seen = (PREFS.seen || []).slice(); (keys || []).map(String).forEach(function (k) { if (seen.indexOf(k) < 0) seen.push(k.slice(0, 200)); });
      return savePrefs({ seen: seen.slice(-300) }).then(function () { return '{"ok":true}'; });
    },
  };

  var TODO = {
    setTodoDone: function (id, done) {
      return sb.from('todos').select('id,cadence').eq('id', String(id)).then(function (r) {
        var t = (saved(r) || [])[0]; if (!t) throw new Error('That to-do isn\'t on the list any more.');
        return sb.from('todo_done').upsert({ todo_id: t.id, period: period(t.cadence, new Date()), done: !!done, done_at: new Date().toISOString(), done_by: ME && ME.id }, { onConflict: 'todo_id,period' }).select('todo_id');
      }).then(function (r) { saved(r, 'That to-do is on someone else\'s list.'); }).then(fresh);
    },
    /* Add a to-do, or change one you added. people = ids of who it is for; more than one makes it a shared item. */
    saveTodo: function (form) {
      form = form || {};
      var title = clean(form.title, 200), people = (form.people || []).map(String).filter(function (v, i, a) { return v && a.indexOf(v) === i; });
      if (!title) throw new Error('Type what needs doing.');
      if (!people.length) throw new Error('Pick at least one person.');
      var row = { title: title, detail: String(form.detail == null ? '' : form.detail).replace(/[\u0000-\u0008\u000b-\u001f]+/g, ' ').trim().slice(0, 1000),
        cadence: ['once', 'weekly', 'monthly'].indexOf(form.cadence) >= 0 ? form.cadence : 'once', due: /^\d{4}-\d{2}-\d{2}$/.test(String(form.due || '')) ? String(form.due) : null, assignees: people };
      var go = form.id ? sb.from('todos').update(row).eq('id', String(form.id)).select('id') : sb.from('todos').insert(Object.assign({ key: 'added' }, row)).select('id');
      return go.then(function (r) { saved(r, form.id ? 'Only the person who added a to-do can change it.' : ''); }).then(fresh);
    },
    removeTodo: function (id) { return sb.from('todos').update({ active: false }).eq('id', String(id)).select('id').then(function (r) { saved(r, 'Only the person who added a to-do can remove it.'); }).then(fresh); },
    getTodoNotes: function (id) {
      var names = {}; TEAM.forEach(function (p) { names[p.id] = p.name; });
      return sb.from('todo_notes').select('id,body,by,at').eq('todo_id', String(id)).order('at', { ascending: false }).limit(200).then(function (r) {
        return JSON.stringify((saved(r) || []).map(function (n) { return { id: n.id, body: n.body, by: names[n.by] || '', mine: !!(ME && n.by === ME.id), at: n.at }; })); });
    },
    addTodoNote: function (id, body) {
      body = String(body == null ? '' : body).replace(/[\u0000-\u0008\u000b-\u001f]+/g, ' ').trim().slice(0, 1000);
      if (!body) throw new Error('Type the note first.');
      return sb.from('todo_notes').insert({ todo_id: String(id), body: body, by: ME && ME.id }).select('id').then(function (r) { saved(r, 'That note didn\'t save.'); return TODO.getTodoNotes(id); });
    },
    deleteTodoNote: function (id, noteId) {
      return sb.from('todo_notes').delete().eq('id', String(noteId)).select('id').then(function (r) { saved(r, 'Only the person who wrote a note can delete it.'); return TODO.getTodoNotes(id); });
    },
  };

  /* ---------- spending: the bank's money in and out. Owner and bookkeeper only; the database refuses everyone else. ---------- */
  var COSTS = ['Cleaner pay', 'Supplies', 'Software & admin', 'Insurance', 'Marketing', 'Vehicle', 'Tax preparer', 'Amex card payments', 'Unknown'];
  var EARNED = ['Jobber payouts', 'Check & cash deposits'];
  var TX = null, RULES = [];
  function loadTx() {
    var all = [], page = function (from) {
      return sb.from('bank_tx').select('id,direction,date,description,amount,grp,category,type,paid_to,notes,sorted_at').order('date', { ascending: false }).order('id').range(from, from + 999).then(function (r) {
        var rows = saved(r) || []; all = all.concat(rows);
        return rows.length === 1000 && from < 20000 ? page(from + 1000) : all;
      });
    };
    return Promise.all([page(0), sb.from('bank_rules').select('*').order('sort').limit(1000)]).then(function (r) { TX = r[0]; RULES = saved(r[1]) || []; return TX; });
  }
  function median(a) { a = a.slice().sort(function (x, y) { return x - y; }); var n = a.length; return !n ? 0 : n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2; }
  function monthAdd(m, n) { var a = m.split('-').map(Number), d = new Date(Date.UTC(a[0], a[1] - 1 + n, 15)); return d.toISOString().slice(0, 7); }
  function mName(m) { return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long' }).format(new Date(m + '-15T12:00:00Z')); }
  function usd(n) { return (n < 0 ? '-$' : '$') + Math.round(Math.abs(n)).toLocaleString('en-US'); }
  /* What a bank line is "about", for spotting the same bill month after month: the payee if named, else the description without numbers. */
  function payKey(t) { return (t.paid_to || t.description.replace(/[0-9#*]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 3).join(' ')).toLowerCase(); }
  function spendData(tx, now) {
    if (!tx.length) return { empty: true, insights: [], months: [], groups: [], toSort: [], recurring: [] };
    var through = tx.reduce(function (m, t) { return t.date > m ? t.date : m; }, ''), cur = through.slice(0, 7), day = +through.slice(8, 10), year = through.slice(0, 4);
    var first = tx.reduce(function (m, t) { return t.date < m ? t.date : m; }, through).slice(0, 7), mkeys = [];
    for (var m = first; m <= cur; m = monthAdd(m, 1)) mkeys.push(m);
    var isCost = function (t) { return t.direction === 'out' && COSTS.indexOf(t.grp) >= 0; };
    var sum = function (f) { return round(tx.reduce(function (s, t) { return f(t) ? s + num(t.amount) : s; }, 0)); };
    var inMonth = function (m, toDay) { return function (t) { return t.date.slice(0, 7) === m && (!toDay || +t.date.slice(8, 10) <= toDay); }; };
    var and = function (a, b) { return function (t) { return a(t) && b(t); }; };
    var grp = function (d, g) { return function (t) { return t.direction === d && t.grp === g; }; };
    var earnedF = function (t) { return t.direction === 'in' && EARNED.indexOf(t.grp) >= 0; };
    var months = mkeys.map(function (k) { var im = inMonth(k), earned = sum(and(im, earnedF)), costs = sum(and(im, isCost)), ownerOut = sum(and(im, grp('out', 'Owner pay & transfers'))), ownerIn = sum(and(im, grp('in', 'Owner money in'))), cleaner = sum(and(im, grp('out', 'Cleaner pay')));
      return { m: k, earned: earned, costs: costs, left: round(earned - costs), ownerTake: round(ownerOut - ownerIn), cleaner: cleaner, cleanerPct: earned ? Math.round(cleaner / earned * 100) : null, partial: k === cur && day < 28 }; });
    var inYear = function (t) { return t.date.slice(0, 4) === year; };
    var ytd = { year: year, earned: sum(and(inYear, earnedF)), costs: sum(and(inYear, isCost)), ownerTake: round(sum(and(inYear, grp('out', 'Owner pay & transfers'))) - sum(and(inYear, grp('in', 'Owner money in')))),
      cleaner: sum(and(inYear, grp('out', 'Cleaner pay'))), taxes: sum(and(inYear, grp('out', 'Taxes (IRS)'))), personal: sum(and(inYear, grp('out', 'Personal'))) };
    ytd.left = round(ytd.earned - ytd.costs); ytd.cleanerPct = ytd.earned ? Math.round(ytd.cleaner / ytd.earned * 100) : null;
    var prev3 = [1, 2, 3].map(function (i) { return monthAdd(cur, -i); }).filter(function (k) { return mkeys.indexOf(k) >= 0; });
    var avgTo = function (f, toDay) { return prev3.length ? round(prev3.reduce(function (s, k) { return s + sum(and(inMonth(k, toDay), f)); }, 0) / prev3.length) : 0; };
    // groups and categories, money out, this year
    var gmap = {};
    tx.filter(function (t) { return t.direction === 'out' && inYear(t); }).forEach(function (t) {
      var g = gmap[t.grp] = gmap[t.grp] || { name: t.grp, cost: COSTS.indexOf(t.grp) >= 0, total: 0, n: 0, cats: {} }; g.total += num(t.amount); g.n++;
      var c = g.cats[t.category] = g.cats[t.category] || { name: t.category, total: 0, n: 0 }; c.total += num(t.amount); c.n++; });
    var groups = Object.keys(gmap).map(function (k) { var g = gmap[k], f = grp('out', g.name); g.total = round(g.total); g.cur = sum(and(inMonth(cur), f)); g.usual = avgTo(f, day);
      g.cats = Object.keys(g.cats).map(function (c) { g.cats[c].total = round(g.cats[c].total); return g.cats[c]; }).sort(function (a, b) { return b.total - a.total; }); return g; })
      .sort(function (a, b) { return (b.cost - a.cost) || b.total - a.total; });
    // recurring bills: the same payee in at least 3 of the last 4 full months, once or twice a month (cleaner pay is not a bill)
    var last4 = [1, 2, 3, 4].map(function (i) { return monthAdd(cur, -i); }), byKey = {};
    tx.filter(function (t) { return isCost(t) && t.grp !== 'Cleaner pay' && t.grp !== 'Unknown'; }).forEach(function (t) { (byKey[payKey(t)] = byKey[payKey(t)] || []).push(t); });
    var recurring = [];
    Object.keys(byKey).forEach(function (k) {
      var list = byKey[k], seen = last4.filter(function (mm) { var n = list.filter(inMonth(mm)).length; return n >= 1 && n <= 2; });
      if (seen.length < 3) return;
      var old = list.filter(function (t) { return last4.indexOf(t.date.slice(0, 7)) >= 0; }), usual = round(median(old.map(function (t) { return num(t.amount); }))), uday = Math.round(median(old.map(function (t) { return +t.date.slice(8, 10); })));
      var latest = list[0], thisMonth = list.filter(inMonth(cur)), l = thisMonth[0] || latest;
      recurring.push({ key: k, name: latest.paid_to || latest.description.slice(0, 40), grp: latest.grp, category: latest.category, usual: usual, day: uday, last: latest.date, lastAmount: num(latest.amount),
        up: usual > 0 && num(l.amount) > usual * 1.08 && num(l.amount) - usual > 3 ? round(num(l.amount) - usual) : 0, paid: thisMonth.length > 0, late: !thisMonth.length && day > uday + 4, due: !thisMonth.length && day <= uday + 4 });
    });
    recurring.sort(function (a, b) { return b.usual - a.usual; });
    var toSort = tx.filter(function (t) { return t.grp === 'Unknown' || /^ask/i.test(t.type); });
    var noName = tx.filter(function (t) { return t.direction === 'out' && t.grp === 'Cleaner pay' && !t.paid_to; });
    // ---- what stands out, in plain words ----
    var I = [], M = months[months.length - 1], P = months[months.length - 2], full = months.filter(function (x) { return !x.partial; }), L = full[full.length - 1];
    var staleDays = Math.floor((now.getTime() - new Date(through + 'T12:00:00Z').getTime()) / DAY);
    if (staleDays > 40) I.push({ tone: 'warn', title: 'Bank data stops at ' + mName(cur) + ' ' + day, text: 'Everything here is ' + staleDays + ' days old. Load the latest bank file to bring it up to date.' });
    var costNow = sum(and(inMonth(cur, day), isCost)), costUsual = avgTo(isCost, day);
    if (P && costUsual > 0) { var pd = Math.round((costNow - costUsual) / costUsual * 100);
      I.push({ tone: pd > 12 ? 'warn' : pd < -12 ? 'good' : 'info', title: 'Business costs are ' + (Math.abs(pd) <= 5 ? 'on their usual pace' : Math.abs(pd) + '% ' + (pd > 0 ? 'above' : 'below') + ' the usual pace'),
        text: usd(costNow) + ' so far in ' + mName(cur) + ' (through the ' + day + 'th). By this day the last ' + prev3.length + ' months averaged ' + usd(costUsual) + '.' }); }
    var jumps = [];
    groups.filter(function (g) { return g.cost; }).forEach(function (g) { g.cats.forEach(function (c) { var f = function (t) { return t.direction === 'out' && t.grp === g.name && t.category === c.name; }, now1 = sum(and(inMonth(cur, day), f)), usual = avgTo(f, day);
      if (now1 > usual * 1.4 && now1 - usual > 75) jumps.push({ name: c.name, grp: g.name, now: now1, usual: usual, more: round(now1 - usual) }); }); });
    jumps.sort(function (a, b) { return b.more - a.more; }).slice(0, 3).forEach(function (j) { I.push({ tone: 'warn', title: j.name + ' is running high', text: usd(j.now) + ' so far this month. It usually sits near ' + usd(j.usual) + ' by now, so that\'s ' + usd(j.more) + ' more.', grp: j.grp, category: j.name }); });
    if (M && M.cleanerPct != null && M.earned > 0) { var usualPct = Math.round(prev3.reduce(function (s, k) { var x = months.filter(function (y) { return y.m === k; })[0]; return s + (x && x.cleanerPct || 0); }, 0) / (prev3.length || 1));
      I.push({ tone: M.cleanerPct > 50 ? 'bad' : M.cleanerPct > 45 ? 'warn' : 'good', title: 'Cleaner pay is ' + M.cleanerPct + '% of what came in this month',
        text: 'The last ' + prev3.length + ' months averaged ' + usualPct + '%. Cleaning companies usually aim to keep it under 45 to 50%.' + (M.cleanerPct > 45 ? ' The quickest fixes are repricing the jobs that run long and filling gap days.' : '') }); }
    if (L) I.push({ tone: L.ownerTake > L.left * 1.1 && L.ownerTake - L.left > 200 ? 'warn' : 'info', title: mName(L.m) + ': ' + usd(L.left) + ' left over after business costs',
      text: 'Earned ' + usd(L.earned) + ', costs ' + usd(L.costs) + '. The owner took ' + usd(L.ownerTake) + (L.ownerTake > L.left ? ', which is ' + usd(L.ownerTake - L.left) + ' more than was left over.' : '.') });
    var ups = recurring.filter(function (r) { return r.up; }), late = recurring.filter(function (r) { return r.late; }), due = recurring.filter(function (r) { return r.due; });
    ups.slice(0, 3).forEach(function (r) { I.push({ tone: 'warn', title: r.name + ' went up ' + usd(r.up), text: 'Latest charge ' + usd(r.lastAmount) + '. It usually runs ' + usd(r.usual) + '. Worth a look or a call.' }); });
    if (due.length && staleDays <= 40) I.push({ tone: 'info', title: usd(due.reduce(function (s, r) { return s + r.usual; }, 0)) + ' in regular bills still to come this month', text: due.slice(0, 5).map(function (r) { return r.name + ' ' + usd(r.usual) + ' (around the ' + r.day + 'th)'; }).join(', ') + (due.length > 5 ? ', and ' + (due.length - 5) + ' more' : '') + '.' });
    if (late.length && staleDays <= 40) I.push({ tone: 'info', title: plur(late.length, 'regular bill') + ' not seen yet this month', text: late.slice(0, 4).map(function (r) { return r.name + ' (usually the ' + r.day + 'th)'; }).join(', ') + '. Cancelled, moved to a card, or just late?' });
    if (toSort.length) I.push({ tone: 'warn', title: plur(toSort.length, 'bank line') + ' not sorted yet', text: usd(toSort.reduce(function (s, t) { return s + num(t.amount); }, 0)) + ' in all. Tap one below to sort it.' });
    if (noName.length) I.push({ tone: 'info', title: plur(noName.length, 'cleaner payment') + ' with no name on ' + (noName.length === 1 ? 'it' : 'them'), text: usd(noName.reduce(function (s, t) { return s + num(t.amount); }, 0)) + ' this year. Each needs a name for the January 1099s.' });
    var opts = function (f) { var o = {}; tx.forEach(function (t) { var v = f(t); if (v) o[v] = 1; }); return Object.keys(o).sort(); };
    return { through: through, month: cur, day: day, staleDays: staleDays, months: months, ytd: ytd, groups: groups, recurring: recurring.slice(0, 40), insights: I,
      toSort: toSort.slice(0, 60).map(txView), toSortCount: toSort.length, noName: { n: noName.length, t: round(noName.reduce(function (s, t) { return s + num(t.amount); }, 0)) },
      options: { groupsOut: opts(function (t) { return t.direction === 'out' && t.grp; }), groupsIn: opts(function (t) { return t.direction === 'in' && t.grp; }), types: opts(function (t) { return t.type; }), payees: opts(function (t) { return t.paid_to; }),
        cats: (function () { var o = {}; tx.forEach(function (t) { (o[t.grp] = o[t.grp] || {})[t.category] = 1; }); Object.keys(o).forEach(function (k) { o[k] = Object.keys(o[k]).sort(); }); return o; })() } };
  }
  function plur(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function txView(t) { return { id: t.id, dir: t.direction, date: t.date, desc: t.description, amount: num(t.amount), grp: t.grp, category: t.category, type: t.type, paidTo: t.paid_to, notes: t.notes, byHand: !!t.sorted_at }; }
  function guessKey(desc) { return String(desc || '').replace(/\s+/g, ' ').trim().split(' ').filter(function (w) { return !/\d/.test(w); }).slice(0, 3).join(' ').slice(0, 60); }   // words with digits are payment numbers and dates: they change every time
  var BANKFILE = null;
  /* A CSV file as rows of cells. Handles quotes, commas and line breaks inside quotes. */
  function csv(text) {
    var rows = [], row = [], cell = '', q = false, i, ch;
    text = text.replace(/^\uFEFF/, '');
    for (i = 0; i < text.length; i++) {
      ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.length > 1 || row[0] !== '') rows.push(row); row = []; }
      else cell += ch;
    }
    row.push(cell); if (row.length > 1 || row[0] !== '') rows.push(row);
    return rows;
  }
  /* The same short reference the first load used, so a line that is already in is never added twice. */
  function bankRef(id) { return crypto.subtle.digest('SHA-256', new TextEncoder().encode(id)).then(function (buf) { return 'b' + Array.prototype.map.call(new Uint8Array(buf).slice(0, 6), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }); }
  /* Strip the bank's boilerplate off a description. */
  function tidyBank(d) {
    return d.replace(/^DB (DEBIT|CRDT) - \d{1,2}-\d{1,2}-\d{4}, /i, '').replace(/,\s*AUTH# \d+ DEBIT CARD (DEBIT|CREDIT)$/i, '').replace(/^WITHDRAWAL POS \d{4} \d{4} \d+ /i, '')
      .replace(/^ELECTRONIC WITHDRAWAL /i, '').replace(/^ELECTRONIC DEPOSIT - /i, '').trim();
  }
  var SPEND = {
    getSpend: function () { return loadTx().then(function (tx) { return JSON.stringify(spendData(tx, new Date())); }); },
    /* The bank lines behind a number: f = { dir, grp, category, month, noName, q }. Newest first, 300 at most. */
    getBankRows: function (f) {
      f = f || {}; var q = String(f.q || '').toLowerCase();
      var go = function (tx) { var rows = tx.filter(function (t) { return (!f.dir || t.direction === f.dir) && (!f.grp || t.grp === f.grp) && (!f.category || t.category === f.category) && (!f.month || t.date.slice(0, 7) === f.month) &&
        (!f.noName || (t.grp === 'Cleaner pay' && !t.paid_to)) && (!q || (t.description + ' ' + t.paid_to + ' ' + t.notes).toLowerCase().indexOf(q) >= 0); });
        return JSON.stringify({ n: rows.length, t: round(rows.reduce(function (s, t) { return s + num(t.amount); }, 0)), rows: rows.slice(0, 300).map(txView), guess: rows[0] ? guessKey(rows[0].description) : '' }); };
      return TX ? Promise.resolve(go(TX)) : loadTx().then(go);
    },
    /* Sort one bank line. With form.same, every unsorted line containing form.contains gets the same answer, and the rule is kept for future bank files. */
    sortBankTx: function (id, form) {
      form = form || {};
      var patch = { grp: clean(form.grp, 60), category: clean(form.category, 80), type: clean(form.type, 40), paid_to: clean(form.paidTo, 80), notes: clean(form.notes, 500) };
      if (!patch.grp) throw new Error('Pick a group.');
      if (!patch.category) throw new Error('Pick or type a category.');
      var contains = clean(form.contains, 120), also = 0;
      if (form.same && contains.length < 3) throw new Error('Give at least 3 letters of bank text to match.');
      return sb.from('bank_tx').update(patch).eq('id', String(id)).select('id,direction').then(function (r) {
        var me = saved(r, 'That bank line isn\'t there any more.')[0];
        if (!form.same) return;
        var like = (TX || []).filter(function (t) { return t.id !== me.id && t.direction === me.direction && !t.sorted_at && t.description.toLowerCase().indexOf(contains.toLowerCase()) >= 0; }).map(function (t) { return t.id; });   // every line with that text that nobody has sorted by hand
        also = like.length;
        return sb.from('bank_rules').insert({ applies: me.direction, contains: contains, grp: patch.grp, category: patch.category, type: patch.type, paid_to: patch.paid_to, sort: 5 }).then(function (x) { saved(x);
          return like.length ? sb.from('bank_tx').update({ grp: patch.grp, category: patch.category, type: patch.type, paid_to: patch.paid_to }).in('id', like).select('id').then(function (y) { saved(y); }) : null; });
      }).then(loadTx).then(function (tx) { var d = spendData(tx, new Date()); d.also = also; return JSON.stringify(d); });
    },
    /* Read a bank file (the CSV the bank lets you download) in the browser. Nothing is saved yet: this returns what would be added. */
    readBankFile: function (text) {
      var rows = csv(String(text || '')), head = (rows.shift() || []).map(function (h) { return String(h).trim().toUpperCase(); });
      var at = function (name) { return head.indexOf(name); }, c = { date: at('DATE'), kind: at('TRANSACTION TYPE'), desc: at('DESCRIPTION'), amount: at('AMOUNT'), id: at('ID'), memo: at('MEMO'), status: at('STATUS') };
      if (c.date < 0 || c.desc < 0 || c.amount < 0 || c.id < 0) throw new Error('That doesn\'t look like the bank\'s file. It needs the columns DATE, DESCRIPTION, AMOUNT and ID.');
      var parsed = [], pending = 0, bad = 0;
      rows.forEach(function (r) {
        if (r.length < 4 || !String(r[c.id] || '').trim()) return;
        if (c.status >= 0 && /pend/i.test(r[c.status])) { pending++; return; }
        var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(r[c.date]).trim()), raw = String(r[c.amount]).trim(), n = Number(raw.replace(/[$,\s()]/g, ''));
        if (!m || isNaN(n) || !n) { bad++; return; }
        var kind = c.kind >= 0 ? String(r[c.kind]).trim().toUpperCase() : '', dir = kind === 'DEBIT' ? 'out' : kind === 'CREDIT' ? 'in' : (n < 0 || /^\(/.test(raw)) ? 'out' : 'in';
        parsed.push({ ref: String(r[c.id]).trim(), direction: dir, date: m[3] + '-' + ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2), raw: String(r[c.desc]).replace(/\s+/g, ' ').trim(), amount: Math.abs(n), memo: c.memo >= 0 ? clean(r[c.memo], 300) : '' });
      });
      if (!parsed.length) throw new Error(pending ? 'Every line in that file is still pending at the bank. Download it again in a few days.' : 'No bank lines were found in that file.');
      return Promise.all([Promise.all(parsed.map(function (x) { return bankRef(x.ref); })), loadTx()]).then(function (r) {   // always a fresh read: another device may have added lines
        var have = {}, seen = {}, fresh = [], inFile = {}, twin = {}, same = 0; r[1].forEach(function (t) { have[t.id] = 1; }); r[0].forEach(function (id) { inFile[id] = 1; });
        // A second guard against adding a line twice: a line already in (same day, direction, amount and text) that this file's references don't account for.
        var key = function (t) { return [t.date, t.direction, Number(t.amount).toFixed(2), String(t.description).toUpperCase()].join('|'); };
        r[1].forEach(function (t) { if (!inFile[t.id]) twin[key(t)] = (twin[key(t)] || 0) + 1; });
        var rules = RULES.slice().sort(function (a, b) { return a.sort - b.sort; }), stamp = 'Bank file loaded ' + new Intl.DateTimeFormat('en-US', { timeZone: CFG.tz, month: 'short', day: 'numeric', year: 'numeric' }).format(new Date());
        parsed.forEach(function (x, i) {
          var id = r[0][i]; if (have[id] || seen[id]) return; seen[id] = 1;
          var up = x.raw.toUpperCase(), rule = rules.filter(function (q) { return q.applies === x.direction && q.contains && up.indexOf(String(q.contains).toUpperCase()) >= 0; })[0];
          var k = key({ date: x.date, direction: x.direction, amount: x.amount, description: tidyBank(x.raw).slice(0, 300) }); if (twin[k]) { twin[k]--; same++; return; }
          fresh.push({ id: id, direction: x.direction, date: x.date, description: tidyBank(x.raw).slice(0, 300), amount: x.amount, grp: rule ? rule.grp : 'Unknown', category: rule ? rule.category : (x.direction === 'out' ? 'Unknown charge' : 'Unknown deposit'),
            type: rule ? rule.type || '' : 'Ask the owner', paid_to: rule ? rule.paid_to || '' : '', notes: x.memo, source: stamp });
        });
        BANKFILE = fresh;
        var unknown = fresh.filter(function (x) { return x.grp === 'Unknown'; }), dates = fresh.map(function (x) { return x.date; }).sort(), tot = function (d) { return round(fresh.reduce(function (s, x) { return x.direction === d ? s + x.amount : s; }, 0)); };
        return JSON.stringify({ inFile: parsed.length, fresh: fresh.length, already: parsed.length - fresh.length - same, same: same, pending: pending, bad: bad, unknown: unknown.length, from: dates[0] || '', to: dates[dates.length - 1] || '', out: tot('out'), 'in': tot('in'),
          unknownSample: unknown.slice(0, 6).map(function (x) { return { date: x.date, desc: x.description, amount: x.amount, dir: x.direction }; }) });
      });
    },
    /* Save the lines readBankFile found. Lines already in are never touched. */
    addBankFile: function () {
      var rows = BANKFILE || []; if (!rows.length) throw new Error('Pick the bank file first.');
      var i = 0, step = function () {
        if (i >= rows.length) return null;
        var part = rows.slice(i, i + 200); i += 200;
        return sb.from('bank_tx').upsert(part, { onConflict: 'id', ignoreDuplicates: true }).select('id').then(function (r) { saved(r); return step(); });
      };
      return Promise.resolve(step()).then(function () { var n = rows.length; BANKFILE = null; return loadTx().then(function (tx) { var d = spendData(tx, new Date()); d.added = n; return JSON.stringify(d); }); });
    },
    /* Put one name on several cleaner payments at once. */
    nameBankTx: function (ids, name) {
      name = clean(name, 80); ids = (ids || []).map(String).slice(0, 300);
      if (!name) throw new Error('Type the name.');
      if (!ids.length) throw new Error('Tick at least one payment.');
      return sb.from('bank_tx').update({ paid_to: name }).in('id', ids).select('id').then(function (r) { saved(r, 'Those payments aren\'t there any more.'); }).then(loadTx).then(function (tx) { return JSON.stringify(spendData(tx, new Date())); });
    },
  };

  /* ---------- clients: everyone the business cleans for, with the facts people look up ---------- */
  function often(days, visitsYear) {
    if (!days) return visitsYear > 1 ? '' : visitsYear === 1 ? 'One visit this year' : '';
    if (days >= 6 && days <= 8) return 'Weekly';
    if (days >= 12 && days <= 16) return 'Every 2 weeks';
    if (days >= 19 && days <= 23) return 'Every 3 weeks';
    if (days >= 26 && days <= 33) return 'Monthly';
    return days < 6 ? 'More than weekly' : 'About every ' + days + ' days';
  }
  var CLIENT = {
    getClients: function () {
      return sb.rpc('hub_clients').then(function (r) {
        var now = Date.now();
        return JSON.stringify((saved(r) || []).map(function (c) {
          var last = time(c.last_visit), next = time(c.next_visit), active = !!next || (last && now - last < 90 * DAY);
          return { id: c.id, name: c.name || c.company_name || 'Client', company: c.company_name && c.company_name !== c.name ? c.company_name : '', phone: c.phone || '', email: c.email || '', url: c.web_uri || '',
            address: [c.street, c.city].filter(Boolean).join(', '), last: c.last_visit || '', lastCrew: (c.last_crew || []).filter(String), next: c.next_visit || '', nextCrew: (c.next_crew || []).filter(String),
            price: c.usual_price == null ? null : num(c.usual_price), often: often(c.every_days, c.visits_year), visitsYear: c.visits_year || 0, owes: round(c.owes), pastDue: round(c.past_due),
            kind: c.is_archived ? 'archived' : active ? 'active' : c.is_lead ? 'lead' : (last ? 'past' : 'none') };
        }).sort(function (a, b) { return a.name.localeCompare(b.name); }));
      });
    },
    /* One client's visits (newest first, with what's coming) and invoices. */
    getClient: function (id) {
      id = String(id);
      return Promise.all([
        sb.from('jobber_visits').select('id,start_at,end_at,all_day,is_complete,title,job_title,job_number,assigned_names,price,invoice_id,invoice_number,street,city,instructions').eq('client_id', id).order('start_at', { ascending: false }).limit(80),
        sb.from('jobber_invoices').select('id,invoice_number,status,total,balance,issued_date,due_date,web_uri').eq('client_id', id).order('issued_date', { ascending: false }).limit(200),
      ]).then(function (r) {
        var visits = saved(r[0]) || [], inv = {}, now = Date.now(); (saved(r[1]) || []).forEach(function (i) { inv[i.id] = i; });
        return JSON.stringify({
          visits: visits.map(function (v) { var i = inv[v.invoice_id]; return { day: v.start_at, time: v.all_day ? '' : clock(new Date(v.start_at)), done: !!v.is_complete, upcoming: time(v.start_at) > now, what: v.title || v.job_title || '',
            crew: (v.assigned_names || []).filter(String), price: num(v.price), invoice: v.invoice_number || '', invStatus: i ? i.status : '', invBalance: i ? num(i.balance) : 0, invUrl: i ? i.web_uri || '' : '', notes: v.instructions || '' }; }),
          invoices: Object.keys(inv).map(function (k) { var i = inv[k]; return { num: i.invoice_number, status: i.status, total: num(i.total), balance: num(i.balance), issued: i.issued_date, due: i.due_date, url: i.web_uri || '' }; }).slice(0, 60),
        });
      });
    },
  };

  /* ---------- the assistant. It reads as you (the server passes your sign-in to the database), and it never saves anything itself:
     a change it suggests comes back here, and only runs, with the page's own functions, after you tap Approve. ---------- */
  function who(names) {
    var staff = TEAM.filter(function (p) { return p.role !== 'cleaner'; });
    return (names || []).map(function (n) { var k = String(n).trim().toLowerCase(), hit = staff.filter(function (p) { return p.name.toLowerCase() === k || p.name.toLowerCase().split(' ')[0] === k; })[0];
      if (!hit) throw new Error('Nobody on the team is called ' + n + '.'); return hit.id; });
  }
  /* Call one of the hub's server functions as the signed-in person. A refusal comes back in plain words. */
  function server(name, body, plain) {
    return sb.functions.invoke(name, { body: body }).then(function (r) {
      if (!r.error) return r.data || {};
      var res = r.error.context; plain = plain || 'That didn\'t go through. Check your connection and try again.';
      if (res && typeof res.json === 'function') return res.json().then(function (j) { throw new Error((j && j.error) || plain); }, function () { throw new Error(plain); });
      throw new Error(plain);
    });
  }

  /* ---------- phone notifications. Each device is switched on separately; the kinds are the person's choice and follow them to every device. ---------- */
  function b64bytes(s) { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); var raw = atob(s + '==='.slice((s.length + 3) % 4)), out = new Uint8Array(raw.length); for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i); return out; }
  var PUSHDEV = window.HUBPUSHDEV || {
    supported: function () { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; },
    permission: function () { return Notification.permission; },
    ask: function () { return Notification.requestPermission(); },
    reg: function () { return navigator.serviceWorker.register('sw.js').then(function () { return navigator.serviceWorker.ready; }); },
    current: function () { return PUSHDEV.reg().then(function (r) { return r.pushManager.getSubscription(); }); },
    subscribe: function (key) { return PUSHDEV.reg().then(function (r) { return r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64bytes(key) }); }); },
  };
  var PUSH_FIRST = { todo_new: true, todo_note: true, todo_due: true, inquiry: true };   // what's on the first time someone switches notifications on
  function deviceLabel() { var u = navigator.userAgent || ''; return (/iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows PC' : 'Device') + (/Edg\//.test(u) ? ', Edge' : /Chrome\//.test(u) ? ', Chrome' : /Firefox\//.test(u) ? ', Firefox' : /Safari\//.test(u) ? ', Safari' : ''); }
  function pushState() {
    var kinds = kindsFor(ME && ME.role).filter(function (k) { return !k[2]; }).map(function (k) { return { kind: k[0], label: k[1], on: !!(PREFS.push || {})[k[0]] }; });
    if (!PUSHDEV.supported()) return Promise.resolve({ supported: false, apple: /iPhone|iPad|iPod/.test(navigator.userAgent || ''), on: false, kinds: kinds });
    return PUSHDEV.current().then(function (sub) {
      if (!sub || PUSHDEV.permission() !== 'granted') return { supported: true, on: false, blocked: PUSHDEV.permission() === 'denied', kinds: kinds };
      return sb.from('push_subs').select('endpoint').eq('endpoint', sub.endpoint).limit(1).then(function (r) { return { supported: true, on: !!(r.data && r.data.length), blocked: false, kinds: kinds }; });
    }).catch(function () { return { supported: true, on: false, blocked: false, kinds: kinds }; });
  }
  var PUSH = {
    getPush: function () { return pushState().then(JSON.stringify); },
    pushOn: function () {
      if (!PUSHDEV.supported()) throw new Error('This browser can\'t show notifications.');
      var asked = PUSHDEV.ask();   // first thing, while the tap still counts
      return Promise.resolve(asked).then(function (p) {
        if (p !== 'granted') throw new Error('Notifications are blocked for the hub on this device. Allow them in the device\'s settings, then try again.');
        return server('push', { action: 'key' }, 'Notifications couldn\'t be set up just now. Try again.');
      }).then(function (d) {
        return PUSHDEV.subscribe(d.publicKey).catch(function () {   // a sign-up left over from another key: drop it and sign up again
          return PUSHDEV.current().then(function (old) { return old ? old.unsubscribe() : null; }).then(function () { return PUSHDEV.subscribe(d.publicKey); });
        });
      }).then(function (sub) { var j = sub.toJSON(); return sb.rpc('push_subscribe', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_label: deviceLabel() }); })
        .then(function (r) { saved(r); return Object.keys(PREFS.push || {}).length ? null : savePrefs({ push: Object.assign(ME && ME.role === 'owner' ? { hours_week: true, limits: true, cash_low: true, money_week: true } : {}, PUSH_FIRST) }); })
        .then(function () { return sb.rpc('push_mark_current'); })
        .then(function () { return server('push', { action: 'test' }).catch(function () {}); })
        .then(pushState).then(JSON.stringify);
    },
    pushOff: function () {
      return PUSHDEV.current().then(function (sub) { if (!sub) return null; return sb.rpc('push_unsubscribe', { p_endpoint: sub.endpoint }).then(function () { return sub.unsubscribe(); }); }).then(pushState).then(JSON.stringify);
    },
    setPush: function (kind, on) {
      if (!NOTICE_KINDS.some(function (k) { return k[0] === kind; })) throw new Error('Unknown kind of notice.');
      var n = Object.assign({}, PREFS.push || {}); if (on) n[kind] = true; else delete n[kind];
      if (!Object.keys(n).length) n.none = true;   // "nothing ticked" is a choice, not "never set up"
      return savePrefs({ push: n }).then(function () { return sb.rpc('push_mark_current'); }).then(pushState).then(JSON.stringify);
    },
    pushTest: function () { return server('push', { action: 'test' }, 'The test didn\'t send. Try again.').then(JSON.stringify); },
  };

  /* A.I.V.A. can make any change the hub's own screens make. Each action still waits for the person's Approve, then runs here as them,
     so the database's rules decide what goes through. Not here on purpose: anything that contacts a client or a cleaner, marks a client
     as texted, writes to Jobber, or handles the bank's sign-in token. [label, argument names in order, money only] */
  var AIVA_ACTIONS = {
    saveSupply: ['Add or change a supply item', ['form']], setSupplyCell: ['Change one cell on the supplies list', ['id', 'field', 'value']], setSupplyOrder: ['Move a supply order along', ['id', 'step', 'form']],
    addSupplyLocation: ['Add a supplies location', ['name', 'copyFrom']], removeSupply: ['Take an item off the supplies list', ['id']],
    saveTodo: ['Add or change a to-do', ['form']], setTodoDone: ['Tick or untick a to-do', ['id', 'done']], removeTodo: ['Remove a to-do', ['id']], addTodoNote: ['Add a note to a to-do', ['id', 'body']], deleteTodoNote: ['Delete a to-do note', ['id', 'noteId']],
    sortBankTx: ['Sort a bank line', ['id', 'form'], 1], nameBankTx: ['Name cleaner payments', ['ids', 'name'], 1], syncBank: ['Check the bank for new lines now', [], 1], pickBankAccounts: ['Pick which bank account the hub follows', ['ids'], 1], unlinkBank: ['Unlink the bank', [], 1],
    setNotify: ['Turn a kind of notice on or off in the bell', ['kind', 'on']], setPush: ['Turn a kind of phone notification on or off', ['kind', 'on']],
    saveCleaner: ['Add or change a cleaner', ['f']], removeCleaner: ['Take a cleaner off the list', ['id']], setOfficeJobber: ['Match an office person to their Jobber name', ['personId', 'name']],
    saveDays: ['Set a cleaner\'s open days and hours', ['personId', 'f']], addUnavailable: ['Add unavailable dates', ['personId', 'f']], removeUnavailable: ['Remove unavailable dates', ['id']],
    putOffers: ['Put next week\'s job offers up', []], okConflict: ['OK a schedule clash', ['visitId', 'personId', 'reason']], saveApplicant: ['Add or change an applicant', ['f']],
    addHot: ['Add a hot zone note to a client', ['clientId', 'name', 'tag', 'note']], removeHot: ['Remove a hot zone note', ['id']], undoOutreach: ['Take back a "texted" mark', ['id']], seeFeedback: ['Mark client feedback as read', []],
    patchPlan: ['Change the plan\'s numbers and settings', ['f'], 1], addForecastItem: ['Add one-time money to the forecast', ['f'], 1], removeForecastItem: ['Remove a one-time item', ['id'], 1],
    markForecastPaid: ['Mark a forecast item as paid', ['key'], 1], saveDebt: ['Add, change or remove a debt', ['f'], 1],
  };
  var AIVA_VIEWS = ['plan', 'spending', 'job_timing', 'team', 'hours', 'notices', 'outreach', 'bank_link', 'client', 'todo_notes'];
  function capJson(x, n) { var j = JSON.stringify(x); return j.length > (n || 15000) ? j.slice(0, n || 15000) + ' …(cut short)' : j; }
  var ASSIST = {
    getAivaActions: function () { var o = {}; Object.keys(AIVA_ACTIONS).forEach(function (k) { o[k] = AIVA_ACTIONS[k][0]; }); return JSON.stringify(o); },
    /* A page the assistant reads as this person sees it. Runs without asking: it changes nothing. */
    aivaView: function (view, a) {
      a = a || {}; var money = !!ME && seesMoney(ME.role);
      if (AIVA_VIEWS.indexOf(view) < 0) throw new Error('No such view.');
      if (['plan', 'spending', 'bank_link'].indexOf(view) >= 0 && !money) return Promise.resolve('Not available from this sign-in.');
      if (view === 'plan') return loadPlan().then(function (p) { saveWatch(p); var F = Object.assign({}, p.forecast), cut = F.today ? dPlus(F.today, 45) : '';
        delete F.days; F.items = (F.items || []).filter(function (x) { return x.d <= cut; }).map(function (x) { return { d: x.d, name: x.name, amount: x.amount, cert: x.cert, key: x.key, id: x.id || undefined, was: x.was || undefined }; });
        return capJson({ settings: p.numbers, forecast: F, limits: p.limits, review: p.review, afford: p.afford, owner_took_avg: p.took, owner_year: p.owner, debts: p.debts, debt_total: p.debtTotal, jobs_that_run_over: p.over.slice(0, 8), clients_who_stopped: p.lost.slice(0, 8), weekly_note: p.note }, 20000); });
      if (view === 'spending') return (TX ? Promise.resolve(TX) : loadTx()).then(function (tx) { var S = spendData(tx, new Date()); return capJson({ through: S.through, months: S.months.slice(-6), ytd: S.ytd, insights: S.insights, groups: S.groups.map(function (g) { return { name: g.name, total: g.total, this_month: g.cur, usual_by_now: g.usual, categories: g.cats.slice(0, 8) }; }), recurring: S.recurring.slice(0, 20), to_sort: S.toSort.slice(0, 25), to_sort_count: S.toSortCount, unnamed_cleaner_payments: S.noName }); });
      if (view === 'job_timing') return jobHours().then(function (h) { return capJson(Object.assign({}, h, { rows: h.rows.map(function (r) { var x = Object.assign({}, r); delete x.list; delete x.url; return x; }) })); });
      if (view === 'team') return Promise.resolve(capJson(LAST && LAST.team));
      if (view === 'hours') return Promise.resolve(capJson(LAST && LAST.hours));
      if (view === 'notices') return Promise.resolve(capJson(LAST && LAST.notices && LAST.notices.items));
      if (view === 'outreach') return loadOutreach().then(function (o) { return capJson({ review: o.review.map(function (r) { return { id: r.id, name: r.name, first: r.first }; }), quiet: o.quiet.map(function (r) { return { id: r.id, name: r.name, last: r.last, often: r.often, price: r.price }; }), texted: o.texted, feedback: o.feedback }); });
      if (view === 'bank_link') return BANKLINK.getBankLink();
      if (view === 'client') { if (!a.id) throw new Error('Which client? Give its id.'); return CLIENT.getClient(String(a.id)).then(function (j) { return j.length > 15000 ? j.slice(0, 15000) : j; }); }
      if (view === 'todo_notes') { if (!a.id) throw new Error('Which to-do? Give its id.'); return TODO.getTodoNotes(String(a.id)); }
    },
    /* Who or what each suggested change touches, read from the hub's own data (never from A.I.V.A.'s words).
       Returns { <change id>: { who: 'plain text', ok: true|false } }; ok false means the id matched nothing. */
    aivaNames: function (pending) {
      var out = {}, jobs = [], one = function (q) { return q.then(function (r) { return (r && r.data && r.data[0]) || null; }, function () { return null; }); };
      var day = function (d) { return d ? shortDay(String(d).slice(0, 10)) : ''; };
      (pending || []).forEach(function (p) {
        if (!p || p.name !== 'hub_action') return;
        var a = (p.input && p.input.args) || {}, f = a.f || a.form || {}, act = p.input.action, put = function (who, okv) { out[p.id] = { who: who, ok: okv !== false && !!who }; };
        var person = function (id, then) { jobs.push(one(sb.from('people').select('id,name,role,active').eq('id', String(id)).limit(1)).then(function (x) { put(x ? then(x) : '', !!x); })); };
        if (act === 'removeCleaner' || (act === 'saveCleaner' && f.id)) person(act === 'removeCleaner' ? a.id : f.id, function (x) { return x.name; });
        else if (act === 'setOfficeJobber' || act === 'saveDays' || act === 'addUnavailable') person(a.personId, function (x) { return x.name; });
        else if (act === 'okConflict') jobs.push(Promise.all([one(sb.from('people').select('id,name').eq('id', String(a.personId)).limit(1)), one(sb.from('jobber_visits').select('id,client_name,start_at').eq('id', String(a.visitId)).limit(1))])
          .then(function (r) { put(r[0] && r[1] ? r[0].name + ' at ' + (r[1].client_name || 'a visit') + ', ' + day(r[1].start_at) : '', !!(r[0] && r[1])); }));
        else if (act === 'removeUnavailable') jobs.push(one(sb.from('unavailable').select('id,person_id,from_date,to_date').eq('id', String(a.id)).limit(1)).then(function (u) {
          if (!u) return put('', false); return one(sb.from('people').select('id,name').eq('id', String(u.person_id)).limit(1)).then(function (x) { put(x ? x.name + ', ' + day(u.from_date) + (u.to_date !== u.from_date ? ' to ' + day(u.to_date) : '') : '', !!x); }); }));
        else if (act === 'saveDebt' && f.id) jobs.push(one(sb.from('debts').select('id,lender').eq('id', String(f.id)).limit(1)).then(function (x) { put(x ? x.lender : '', !!x); }));
        else if ((act === 'saveTodo' && f.id) || ['setTodoDone', 'removeTodo', 'addTodoNote', 'deleteTodoNote'].indexOf(act) >= 0) {
          var tid = act === 'saveTodo' ? f.id : a.id;
          jobs.push(one(sb.from('todos').select('id,title').eq('id', String(tid)).limit(1)).then(function (t) {
            if (!t || act !== 'deleteTodoNote') return put(t ? t.title : '', !!t);
            return one(sb.from('todo_notes').select('id,todo_id,body').eq('id', String(a.noteId)).limit(1)).then(function (n) { var good = n && String(n.todo_id) === String(t.id); put(good ? t.title + ': "' + String(n.body || '').slice(0, 60) + '"' : '', !!good); }); }));
        }
        else if ((act === 'saveSupply' && f.id) || ['setSupplyCell', 'setSupplyOrder', 'removeSupply'].indexOf(act) >= 0)
          jobs.push(one(sb.from('supplies').select('id,item,location').eq('id', String(act === 'saveSupply' ? f.id : a.id)).limit(1)).then(function (x) { put(x ? x.item + ' (' + x.location + ')' : '', !!x); }));
        else if (act === 'addHot') jobs.push(one(sb.from('jobber_clients').select('id,name').eq('id', String(a.clientId)).limit(1)).then(function (x) { put(x ? x.name : '', !!x); }));
        else if (act === 'removeHot') jobs.push(one(sb.from('client_hot').select('id,client_name,note').eq('id', String(a.id)).limit(1)).then(function (x) { put(x ? (x.client_name || 'a client') + ': "' + String(x.note || '').slice(0, 60) + '"' : '', !!x); }));
        else if (act === 'removeForecastItem' || act === 'markForecastPaid') jobs.push(loadPlan().then(function (pl) {
          var items = act === 'removeForecastItem' ? (pl.numbers.items || []) : ((pl.forecast && pl.forecast.items) || []);
          var x = items.filter(function (i) { return act === 'removeForecastItem' ? String(i.id) === String(a.id) : i.key === a.key; })[0];
          put(x ? x.name + (x.d ? ', ' + day(x.d) : '') : '', !!x); }, function () { put('', false); }));
      });
      return Promise.all(jobs).then(function () { return JSON.stringify(out); });
    },
    askAssistant: function (messages) { return server('assistant', { messages: messages }, 'The assistant didn\'t answer. Check your connection and try again.').then(JSON.stringify); },
    runAssistantChange: function (name, a) {
      a = a || {}; var ok = function () { return '{"ok":true}'; };
      if (AIVA_VIEWS.indexOf(name) >= 0) throw new Error('A view isn\'t a change.');
      if (name === 'add_todo') return TODO.saveTodo({ title: a.title, detail: a.detail, people: who(a.people), cadence: a.repeats, due: a.due }).then(ok);
      if (name === 'set_todo_done') return TODO.setTodoDone(a.id, !!a.done).then(ok);
      if (name === 'add_todo_note') return TODO.addTodoNote(a.id, a.note).then(ok);
      if (name === 'add_supply') return SUPPLY.saveSupply({ item: a.item, location: a.location, have: a.have }).then(ok);
      if (name === 'set_supply') return Promise.resolve(a.have == null ? null : SUPPLY.setSupplyCell(a.id, 'have', a.have)).then(function () { return a.note == null ? null : SUPPLY.setSupplyCell(a.id, 'note', a.note); }).then(ok);
      if (name === 'supply_order_step') return SUPPLY.setSupplyOrder(a.id, a.step, { qty: a.qty, cost: a.cost, have: a.have }).then(ok);
      if (name === 'sort_bank_line') return (TX ? Promise.resolve() : loadTx()).then(function () { return SPEND.sortBankTx(a.id, { grp: a.group, category: a.category, type: a.type || 'Business', paidTo: a.paid_to, notes: a.notes, same: !!a.same_text, contains: a.same_text }); }).then(ok);
      if (name === 'name_cleaner_payments') return SPEND.nameBankTx(a.ids, a.name).then(ok);
      if (name === 'hub_action') {
        var c = AIVA_ACTIONS[a.action]; if (!c) throw new Error('That kind of change isn\'t available.');
        if (c[2] && !(ME && seesMoney(ME.role))) throw new Error('That change is for the office team.');
        var got = a.args && typeof a.args === 'object' ? a.args : {}, args = Array.isArray(a.args) ? a.args : c[1].map(function (k) { return got[k]; });
        if (a.action === 'saveTodo' && args[0]) args[0] = Object.assign({}, args[0], { people: who(args[0].people || args[0].for || []) });
        var doer = SUPPLY[a.action] || TODO[a.action] || SPEND[a.action] || NOTICE[a.action] || PUSH[a.action] || TEAMFN[a.action] || BANKLINK[a.action] || PLANFN[a.action] || OUTFN[a.action] || HOTFN[a.action];
        return (a.action === 'sortBankTx' && !TX ? loadTx() : Promise.resolve()).then(function () { return doer.apply(null, args); }).then(ok);
      }
      throw new Error('That kind of change isn\'t available.');
    },
    /* What the page needs to describe a bank line on an approval card. */
    getBankLine: function (id) { return (TX ? Promise.resolve(TX) : loadTx()).then(function (tx) { var t = tx.filter(function (x) { return x.id === String(id); })[0]; return JSON.stringify(t ? txView(t) : null); }); },
  };

  /* ---------- the team: cleaners (independent contractors), the days they're open for jobs, dates they're unavailable, weekly job offers, hiring ---------- */
  var WD = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], WDNAME = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
  function wdKey(d) { return parts(d, { weekday: 'short' }).weekday.toLowerCase().slice(0, 3); }
  function mins(d) { var p = parts(d, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); return (+p.hour % 24) * 60 + +p.minute; }
  function hm(t) { var m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m ? +m[1] * 60 + +m[2] : null; }
  function hmText(t) { var n = hm(t); if (n == null) return ''; var h = Math.floor(n / 60), mm = n % 60; return ((h + 11) % 12 + 1) + (mm ? ':' + ('0' + mm).slice(-2) : '') + (h < 12 ? ' AM' : ' PM'); }
  function shortDay(iso) { return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(iso + 'T12:00:00Z')); }
  function cleanDays(days) { var out = {}; WD.forEach(function (k) { var d = (days || {})[k]; if (!d) return; var f = hm(d.from), t = hm(d.to); out[k] = (f != null && t != null && t > f) ? { from: String(d.from).slice(0, 5), to: String(d.to).slice(0, 5) } : {}; }); return out; }
  function daysText(days) { var on = WD.filter(function (k) { return (days || {})[k]; }); return on.length ? 'Open ' + on.map(function (k) { return WDNAME[k]; }).join(', ') : ''; }
  function unavView(u) { return { id: u.id, from: u.from_date, to: u.to_date, fromTime: u.from_time || '', toTime: u.to_time || '', note: u.note || '' }; }
  /* Why a visit clashes with what the cleaner has told the business, if it does. */
  function clashes(v, c, others) {
    var st = new Date(v.start_at), en = v.end_at ? new Date(v.end_at) : new Date(st.getTime() + 2 * 36e5), day = ymd(st), a = v.all_day ? 0 : mins(st), b = v.all_day ? 1440 : Math.max(a + 1, ymd(en) === day ? mins(en) : 1440), why = [];
    c.unavailable.forEach(function (u) { if (u.from > day || u.to < day) return; var f = hm(u.fromTime), t = hm(u.toTime); if (f != null && t != null && (b <= f || a >= t)) return;
      why.push('is unavailable ' + (u.from === u.to ? shortDay(u.from) : shortDay(u.from) + ' to ' + shortDay(u.to)) + (f != null && t != null ? ', ' + hmText(u.fromTime) + ' to ' + hmText(u.toTime) : '') + (u.note ? ' (' + u.note + ')' : '')); });
    var k = wdKey(st), d = c.days[k];
    if (Object.keys(c.days).length && !d) why.push('isn\'t open for jobs on ' + new Intl.DateTimeFormat('en-US', { timeZone: CFG.tz, weekday: 'long' }).format(st) + 's');
    else if (d && d.from && !v.all_day && (a < hm(d.from) || b > hm(d.to))) why.push('is open ' + hmText(d.from) + ' to ' + hmText(d.to) + ' that day');
    // Jobber's end times are a generous block, not when the clean really ends, so overlapping blocks are normal (a 9:30 job "until 12:30" and a 12:00 job).
    // Only two visits booked to start at the same time (under 30 minutes apart) count as double-booked.
    others.forEach(function (o) { if (o.id === v.id || o.all_day || v.all_day) return; if (Math.abs(time(o.start_at) - st.getTime()) < 30 * 6e4) why.push('is also booked at ' + (o.client_name || 'another job') + ' at ' + clock(new Date(o.start_at))); });
    return why;
  }
  function teamSection(people, avail, unav, visits, offers, overrides, applicants, team, now, office) {
    office = office || [];
    // People on the office team who also clean count here too, so their visits show in the week ahead and in clash checks. They don't get job offers.
    people = people.concat(office.filter(function (p) { return p.jobber_name; }).map(function (p) { return { id: p.id, name: p.name, role: 'cleaner', active: true, user_id: 'office', jobber_name: p.jobber_name, office: p.role }; }));
    var names = {}; team.forEach(function (p) { names[p.id] = p.name; });
    var today = ymd(now), thisMon = startOfWeek(now), nextMon = addDays(thisMon, 7), afterMon = addDays(thisMon, 14), week = ymd(nextMon);
    var cleaners = people.filter(function (p) { return p.role === 'cleaner' && p.active; }).map(function (p) {
      var a = avail.filter(function (x) { return x.person_id === p.id; })[0] || {};
      return { id: p.id, name: p.name, office: p.office || '', email: p.email || '', phone: p.phone || '', jobberName: p.jobber_name || '', signedIn: !!p.user_id, days: cleanDays(a.days), hoursWanted: a.hours_wanted == null ? '' : a.hours_wanted, note: a.note || '',
        unavailable: unav.filter(function (u) { return u.person_id === p.id && u.to_date >= today; }).sort(function (x, y) { return x.from_date < y.from_date ? -1 : 1; }).map(unavView) }; });
    var byName = {}; cleaners.forEach(function (c) { if (c.jobberName) byName[c.jobberName] = c; });
    var ok = {}; overrides.forEach(function (o) { ok[o.visit_id + '|' + o.person_id] = { reason: o.reason, by: names[o.by] || '', at: o.at }; });
    var off = {}; offers.forEach(function (o) { off[o.visit_id + '|' + o.person_id] = o; });
    var coming = visits.filter(function (v) { return v.start_at && time(v.start_at) > now.getTime() - 12 * 36e5; }), conflicts = [], offerRows = [], dayKeys = [];
    for (var i = 0; i < 7; i++) dayKeys.push(ymd(addDays(localMidnight(today), i)));
    cleaners.forEach(function (c) {
      var mine = coming.filter(function (v) { return c.jobberName && (v.assigned_names || []).indexOf(c.jobberName) >= 0; });
      c.jobs7 = mine.filter(function (v) { return ymd(new Date(v.start_at)) <= dayKeys[6]; }).length;
      c.week = dayKeys.map(function (d) { var n = mine.filter(function (v) { return ymd(new Date(v.start_at)) === d; }).length, k = wdKey(new Date(d + 'T17:00:00Z'));
        var away = c.unavailable.some(function (u) { return u.from <= d && u.to >= d && !u.fromTime; }), told = Object.keys(c.days).length > 0;
        return { day: d, jobs: n, state: away ? 'away' : !told ? 'unknown' : c.days[k] ? (n ? 'busy' : 'open') : 'closed' }; });
      mine.forEach(function (v) {
        if (v.is_complete) return;
        var why = clashes(v, c, mine), key = v.id + '|' + c.id;
        if (why.length) conflicts.push({ visitId: v.id, personId: c.id, name: c.name, client: v.client_name || '', start: v.start_at, when: shortDay(ymd(new Date(v.start_at))) + (v.all_day ? '' : ', ' + clock(new Date(v.start_at))), why: why, ok: ok[key] || null });
        var t = time(v.start_at);
        if (!c.office && t >= nextMon.getTime() && t < afterMon.getTime()) { var o = off[key]; offerRows.push({ visitId: v.id, personId: c.id, name: c.name, client: v.client_name || '', start: v.start_at, when: shortDay(ymd(new Date(v.start_at))) + (v.all_day ? '' : ', ' + clock(new Date(v.start_at))),
          status: o ? o.status : '', note: o ? o.note : '', answeredAt: o ? o.answered_at : '' }); }
      });
    });
    conflicts.sort(function (a, b) { return time(a.start) - time(b.start); }); offerRows.sort(function (a, b) { return time(a.start) - time(b.start); });
    var count = function (st) { return offerRows.filter(function (r) { return r.status === st; }).length; };
    var stale = offers.filter(function (o) { return o.week === week && !offerRows.some(function (r) { return r.visitId === o.visit_id && r.personId === o.person_id; }); }).length;
    return { officeTeam: office.map(function (p) { return { id: p.id, name: p.name, role: p.role, jobberName: p.jobber_name || '' }; }), cleaners: cleaners, conflicts: conflicts, open: conflicts.filter(function (c) { return !c.ok; }).length, days: dayKeys,
      offers: { week: week, rows: offerRows, notUp: count(''), waiting: count('waiting'), accepted: count('accepted'), declined: count('declined'), conflict: count('conflict'), stale: stale },
      applicants: applicants.map(function (a) { return { id: a.id, name: a.name, phone: a.phone, email: a.email, source: a.source, stage: a.stage, phoneScore: a.phone_score, trialScore: a.trial_score, openDays: a.open_days, standardsSigned: a.standards_signed || '',
        checkinDate: a.checkin_date || '', checkinDone: !!a.checkin_done, notes: a.notes, created: a.created_at, checkinDue: a.stage === 'active' && !a.checkin_done && !!a.checkin_date && a.checkin_date <= today }; }) };
  }
  function teamQueries(now) {
    var today0 = localMidnight(ymd(now));
    return [soft(sb.from('people').select('id,name,email,phone,jobber_name,role,active,user_id').eq('role', 'cleaner').limit(200), 'The team'),
      soft(sb.from('availability').select('person_id,days,hours_wanted,note').limit(500), 'Open days'),
      soft(sb.from('unavailable').select('id,person_id,from_date,to_date,from_time,to_time,note').gte('to_date', ymd(now)).limit(1000), 'Unavailable dates'),
      soft(sb.from('jobber_visits').select('id,start_at,end_at,all_day,is_complete,client_name,assigned_names').gte('start_at', today0.toISOString()).lt('start_at', addDays(today0, 16).toISOString()).order('start_at').limit(1500), 'The schedule'),
      soft(sb.from('offers').select('visit_id,person_id,week,status,note,answered_at').gte('week', ymd(startOfWeek(now))).limit(2000), 'Job offers'),
      soft(sb.from('visit_overrides').select('visit_id,person_id,reason,by,at').gte('at', addDays(today0, -30).toISOString()).limit(1000), 'Schedule notes'),
      soft(sb.from('applicants').select('*').order('created_at', { ascending: false }).limit(500), 'Hiring'),
      soft(sb.rpc('team_office'), 'The office team'),
      soft(sb.from('client_hot').select('id,client_id,tag,note').eq('active', true).order('created_at').limit(5000), 'Hot zones')];
  }
  var TEAMFN = {
    saveCleaner: function (f) {
      f = f || {}; var row = { name: clean(f.name, 80), email: clean(f.email, 200).toLowerCase(), phone: clean(f.phone, 40) || null, jobber_name: clean(f.jobberName, 120) || null };
      if (!row.name) throw new Error('Type the cleaner\'s name.');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(row.email)) throw new Error('Type the email they\'ll sign in with.');
      var go = f.id ? sb.from('people').update(row).eq('id', String(f.id)).eq('role', 'cleaner').select('id')
        // a cleaner who was taken off the list keeps their row (email is unique), so adding them again brings that row back
        : sb.from('people').select('id').eq('role', 'cleaner').eq('active', false).eq('email', row.email).limit(1).then(function (r) {
            if (r.error) throw r.error;
            var old = (r.data || [])[0];
            return old ? sb.from('people').update(Object.assign({ active: true }, row)).eq('id', String(old.id)).eq('role', 'cleaner').select('id')
              : sb.from('people').insert(Object.assign({ role: 'cleaner' }, row)).select('id');
          });
      return go.then(function (r) { saved(r, 'That cleaner isn\'t on the list any more.', 'That email is already on the hub\'s list. If this is someone on the office team who also cleans, close this and use "Office team who clean" instead.'); }).then(fresh);
    },
    /* Someone on the office team who also cleans: set the name Jobber uses for them, so their visits are counted. Blank takes them off. */
    setOfficeJobber: function (personId, name) { return sb.rpc('set_jobber_name', { p_person: String(personId), p_name: clean(name, 120) }).then(function (r) { saved(r); }).then(fresh); },
    removeCleaner: function (id) { return sb.from('people').update({ active: false }).eq('id', String(id)).eq('role', 'cleaner').select('id').then(function (r) { saved(r, 'That cleaner isn\'t on the list any more.'); }).then(fresh); },
    /* Open-for-jobs days. The cleaner sets their own; the office can enter them for someone. */
    saveDays: function (personId, f) {
      f = f || {}; var h = f.hoursWanted === '' || f.hoursWanted == null ? null : Math.round(Number(f.hoursWanted));
      if (h != null && (isNaN(h) || h < 0 || h > 80)) throw new Error('Hours wanted is a number from 0 to 80, or leave it blank.');
      return sb.from('availability').upsert({ person_id: String(personId || (ME && ME.id)), days: cleanDays(f.days), hours_wanted: h, note: clean(f.note, 300) }, { onConflict: 'person_id' }).select('person_id').then(function (r) { saved(r); }).then(fresh);
    },
    addUnavailable: function (personId, f) {
      f = f || {}; var iso = /^\d{4}-\d{2}-\d{2}$/, from = String(f.from || ''), to = String(f.to || f.from || '');
      if (!iso.test(from) || !iso.test(to)) throw new Error('Pick the date.');
      if (to < from) throw new Error('The last day is before the first day.');
      var ft = hm(f.fromTime), tt = hm(f.toTime); if ((ft == null) !== (tt == null) || (ft != null && tt <= ft)) throw new Error('Give both times, with the end after the start, or leave both blank for the whole day.');
      return sb.from('unavailable').insert({ person_id: String(personId || (ME && ME.id)), from_date: from, to_date: to, from_time: ft == null ? null : f.fromTime, to_time: tt == null ? null : f.toTime, note: clean(f.note, 200) }).select('id').then(function (r) { saved(r); }).then(fresh);
    },
    removeUnavailable: function (id) { return sb.from('unavailable').delete().eq('id', String(id)).select('id').then(function (r) { saved(r, 'That date was already removed.'); }).then(fresh); },
    /* Put next week's jobs up as offers. New visits are added; answers already given are kept; offers for visits that moved away are taken down. */
    putOffers: function () {
      return buildData().then(function (d) {
        var o = d.team.offers, rows = o.rows.filter(function (r) { return !r.status; }).map(function (r) { return { visit_id: r.visitId, person_id: r.personId, week: o.week }; });
        var add = rows.length ? sb.from('offers').upsert(rows, { onConflict: 'visit_id,person_id', ignoreDuplicates: true }).select('visit_id').then(function (r) { saved(r, '', ''); }) : Promise.resolve();
        return add.then(function () { return sb.from('offers').select('visit_id,person_id').eq('week', o.week).limit(2000); }).then(function (r) {
          var gone = (saved(r) || []).filter(function (x) { return !o.rows.some(function (y) { return y.visitId === x.visit_id && y.personId === x.person_id; }); });
          return Promise.all(gone.map(function (x) { return sb.from('offers').delete().eq('visit_id', x.visit_id).eq('person_id', x.person_id); }));
        });
      }).then(fresh);
    },
    /* The manager or owner has looked at a clash and is fine with it. The reason is kept with who and when. */
    okConflict: function (visitId, personId, reason) {
      reason = clean(reason || '', 300);   // a reason is optional
      return sb.from('visit_overrides').upsert({ visit_id: String(visitId), person_id: String(personId), reason: reason, by: ME && ME.id, at: new Date().toISOString() }, { onConflict: 'visit_id,person_id' }).select('visit_id').then(function (r) { saved(r, 'Only the manager or the owner can OK a clash.'); }).then(fresh);
    },
    saveApplicant: function (f) {
      f = f || {}; var day = function (v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null; }, score = function (v, max, what) { if (v === '' || v == null) return null; var n = Math.round(Number(v)); if (isNaN(n) || n < 0 || n > max) throw new Error(what + ' is a number from 0 to ' + max + '.'); return n; };
      var row = { name: clean(f.name, 120), phone: clean(f.phone, 40), email: clean(f.email, 200), source: clean(f.source, 80), stage: ['applied', 'phone', 'trial', 'offered', 'active', 'no'].indexOf(f.stage) >= 0 ? f.stage : 'applied',
        phone_score: score(f.phoneScore, 25, 'The phone score'), trial_score: score(f.trialScore, 30, 'The trial score'), open_days: clean(f.openDays, 200), standards_signed: day(f.standardsSigned), checkin_date: day(f.checkinDate), checkin_done: !!f.checkinDone,
        notes: String(f.notes == null ? '' : f.notes).replace(/[\u0000-\u0008\u000b-\u001f]+/g, ' ').trim().slice(0, 2000) };
      if (!row.name) throw new Error('Type the person\'s name.');
      if (row.stage === 'active' && !row.checkin_date) row.checkin_date = ymd(addDays(new Date(), 30));   // the 30-day check-in
      var go = f.id ? sb.from('applicants').update(row).eq('id', String(f.id)).select('id') : sb.from('applicants').insert(row).select('id');
      return go.then(function (r) { saved(r, 'That person isn\'t on the list any more.'); }).then(fresh);
    },
    /* Moves someone on the hiring list without touching anything else. 'no' takes them off the list; the record is kept. */
    setApplicantStage: function (id, stage) {
      if (['applied', 'phone', 'trial', 'offered', 'active', 'no'].indexOf(stage) < 0) throw new Error('Pick a stage.');
      return sb.from('applicants').update({ stage: stage }).eq('id', String(id)).select('id').then(function (r) { saved(r, 'That person isn\'t on the list any more.'); }).then(fresh);
    },
    /* A cleaner answers one of their job offers. */
    answerOffer: function (visitId, status, note) {
      if (['accepted', 'declined', 'conflict'].indexOf(status) < 0) throw new Error('Pick accept, decline or report a conflict.');
      return sb.from('offers').update({ status: status, note: clean(note, 300) }).eq('visit_id', String(visitId)).eq('person_id', ME && ME.id).select('visit_id').then(function (r) { saved(r, 'That offer isn\'t up any more.'); }).then(fresh);
    },
    getJobberNames: function () { return sb.rpc('jobber_names').then(function (r) { return JSON.stringify((saved(r) || []).map(function (x) { return x.name; })); }); },
  };
  /* What a cleaner sees: their own jobs, their offers, their open days and unavailable dates. Nothing about money or other people. */
  function cleanerData(me, now) {
    WARN = [];
    return Promise.all([ask(sb.rpc('my_jobs'), 'Your jobs'), soft(sb.from('offers').select('visit_id,status,note,week,answered_at').limit(500), 'Your job offers'),
      soft(sb.from('availability').select('days,hours_wanted,note').limit(1), 'Your open days'), soft(sb.from('unavailable').select('id,from_date,to_date,from_time,to_time,note').gte('to_date', ymd(now)).order('from_date').limit(200), 'Your unavailable dates'), soft(sb.rpc('my_hot'), 'Notes for your jobs')]).then(function (r) {
      var hot = {}; r[4].forEach(function (h) { (hot[h.visit_id] = hot[h.visit_id] || []).push({ tag: h.tag, note: h.note }); });
      var off = {}; r[1].forEach(function (o) { off[o.visit_id] = o; });
      var a = r[2][0] || {}, nextMon = addDays(startOfWeek(now), 7).getTime(), afterMon = addDays(startOfWeek(now), 14).getTime();
      var jobs = r[0].filter(function (v) { return time(v.start_at) < afterMon; }).map(function (v) { var o = off[v.id], st = new Date(v.start_at);
        return { id: v.id, day: ymd(st), dayText: shortDay(ymd(st)), time: v.all_day ? 'Any time' : clock(st), endTime: v.all_day || !v.end_at ? '' : clock(new Date(v.end_at)), client: v.client_name || '', what: v.title || '', address: [v.street, v.city].filter(Boolean).join(', '),
          notes: v.instructions || '', hot: hot[v.id] || [], crew: (v.crew || []).filter(String), done: !!v.is_complete, next: st.getTime() >= nextMon, offer: o ? o.status : '', offerNote: o ? o.note : '' }; });
      return { loadWarnings: warnings(), updated: now.toISOString(), built: CFG.version, version: CFG.version, me: { name: me.name, role: 'cleaner', cleaner: true },
        mine: { id: me.id, jobs: jobs, days: cleanDays(a.days), hoursWanted: a.hours_wanted == null ? '' : a.hours_wanted, note: a.note || '', unavailable: r[3].map(unavView), answerBy: CFG.answerBy,
          waiting: jobs.filter(function (j) { return j.offer === 'waiting'; }).length } };
    });
  }

  /* ---------- the bank link (SimpleFIN): a read-only daily feed of the checking account. Owner and bookkeeper only. ---------- */
  function linkView(r) { var x = (saved(r) || [])[0]; return JSON.stringify(x ? { linked: true, accounts: x.accounts || [], picked: x.picked || [], since: x.since, lastTry: x.last_try, lastOk: x.last_ok, error: x.last_error || '', added: x.last_added, balance: x.balance == null ? null : num(x.balance), balanceAt: x.balance_at } : { linked: false }); }
  var BANKLINK = {
    getBankLink: function () { return sb.rpc('bank_link_status').then(linkView); },
    linkBank: function (token) { token = String(token || '').replace(/\s+/g, ''); if (token.length < 40) throw new Error('Paste the whole setup token from SimpleFIN.'); return server('bank-link', { action: 'claim', token: token }, 'The link didn\'t go through. Try again.').then(BANKLINK.getBankLink); },
    pickBankAccounts: function (ids) { return server('bank-link', { action: 'pick', accounts: ids }).then(function () { return server('bank-link', { action: 'sync' }).catch(function () {}); }).then(function () { TX = null; return BANKLINK.getBankLink(); }); },
    syncBank: function () { return server('bank-link', { action: 'sync' }, 'The bank couldn\'t be checked just now.').then(function (r) { TX = null; return JSON.stringify(r); }); },
    unlinkBank: function () { return server('bank-link', { action: 'unlink' }).then(BANKLINK.getBankLink); },
  };

  /* ---------- the money plan: review, what the business can pay, cash look-ahead, debts, jobs that run over, clients who stopped ---------- */
  var PLAN_DEFAULT = { payRate: 25, taxPct: 15, payroll: null, balance: null, balanceAt: '',
    cushion: null, payDay: 'Tue', payLag: 0, ownerWeek: null, ownerDays: ['Fri'], taxWeek: 0, feePct: 3, holdPct: 12, booked: true, rates: {}, clientRates: [], items: [], done: [] };

  /* ---------- the checking forecast: start from the checking balance and walk forward one day at a time ----------
     Money in: Jobber payouts on the way (sure), open invoices by due date and booked visits (expected), less card fees and the Jobber Capital hold.
     Money out: cleaner pay on the pay day, regular bills, debt payments, owner pay, tax savings, everyday spending, one-time items.
     Anything dated before the balance was taken is already in it. Something due in the last 10 days that the bank hasn't shown yet counts today. */
  var FWD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], FC_DAYS = 730;
  function dPlus(iso, n) { return new Date(Date.parse(iso + 'T12:00:00Z') + n * DAY).toISOString().slice(0, 10); }
  function dBetween(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / DAY); }
  function dDow(iso) { return new Date(iso + 'T12:00:00Z').getUTCDay(); }
  function sameName(a, b) { return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase(); }
  function forecastData(o) {
    var P = o.P, S = o.S, tx = o.tx, now = o.now, today = ymd(now), through = S.through || '';
    // Jobber only holds booked visits about a year ahead; past the last full week of them the money in would stop while the bills carry on, so the forecast stops there.
    var lastV = o.visits.reduce(function (m, v) { var d = ymd(new Date(v.start_at)); return d > m ? d : m; }, ''), nDays = FC_DAYS;
    if (lastV) nDays = Math.max(60, Math.min(FC_DAYS, dBetween(today, lastV) - 6));
    var end = dPlus(today, nDays - 1);
    var linked = !!(o.link && o.link.balance != null), start = linked ? num(o.link.balance) : (P.balance == null || P.balance === '' ? null : num(P.balance));
    var startAt = linked ? o.link.balance_at : P.balanceAt, from = startAt ? ymd(new Date(startAt)) : today; if (from > today) from = today;
    var carryFrom = dPlus(today, -10) > from ? dPlus(today, -10) : from, done = {}; (P.done || []).forEach(function (k) { done[k] = 1; });
    var seenLine = function (grp, a, b) { return tx.some(function (t) { return t.grp === grp && t.date >= a && (!b || t.date <= b); }); };
    var items = [];
    // posted: the bank lines cover the day and show it, or (no bank lines that late) it was before the balance was taken
    var put = function (d, kind, key, name, amount, cert, seen, extra) {
      if (!amount || d > end || done[key]) return;
      if (d < today) { if (d < carryFrom) return; if (through >= d ? seen() : d < from) return; }
      items.push(Object.assign({ d: d < today ? today : d, was: d < today ? d : '', kind: kind, key: key, name: name, amount: round(amount), cert: cert }, extra || {}));
    };
    // ---- money in ----
    var feeK = 1 - num(P.feePct) / 100, hold = num(P.holdPct) / 100, cap = o.debts.filter(function (x) { return /jobber\s*capital/i.test(x.lender) && num(x.balance) > 0; })[0], capLeft = cap ? num(cap.balance) : 0, capOff = '', capHeld = 0;
    // Jobber takes the Capital hold out of every card and bank payout, so the balance goes down by itself after it was last typed in.
    var capSince = cap && cap.updated_at ? ymd(new Date(cap.updated_at)) : '';
    if (cap && capSince) o.pay.forEach(function (p) { var d = ymd(new Date(p.entry_date)); if (!viaJobber(p.record_type) || d <= capSince || d >= today) return; capHeld += (p.adjustment_type === 'REFUND' ? -1 : 1) * num(p.amount) * feeK * hold; });
    capHeld = round(Math.max(0, Math.min(capLeft, capHeld))); capLeft = round(capLeft - capHeld);
    // clients whose last payment was by check or cash: no card fee, no Capital hold
    var plainPay = {}, lastPay = {}; o.pay.forEach(function (p) { var c = String(p.client_name || '').toLowerCase(); if (!c || p.adjustment_type === 'REFUND') return; if (!lastPay[c] || p.entry_date > lastPay[c]) { lastPay[c] = p.entry_date; plainPay[c] = !viaJobber(p.record_type); } });
    var plainFor = function (c) { return !!plainPay[String(c || '').toLowerCase()]; };
    var ins = {}, addIn = function (d, kind, cert, name, gross, what, plain) { var k = kind + (plain ? ':ck' : '') + ':' + d, g = ins[k] = ins[k] || { d: d, kind: kind, cert: cert, name: plain ? name + ' (check or cash)' : name, gross: 0, n: 0, what: [], plain: !!plain }; g.gross += gross; g.n++; if (what && g.what.length < 6) g.what.push(what); };
    var payFrom = dPlus(today, -15);
    o.pay.forEach(function (p) { if (!viaJobber(p.record_type) || ymd(new Date(p.entry_date)) < payFrom) return; var eta = bankDay(ymd(new Date(p.entry_date)), method(p.record_type) === 'Bank transfer' ? 4 : 2);
      addIn(eta, 'payout', 'sure', 'Jobber payout', (p.adjustment_type === 'REFUND' ? -1 : 1) * num(p.amount), p.client_name); });
    var openInv = o.inv.filter(function (i) { return num(i.balance) > 0.005; });
    openInv.forEach(function (i) { if (i.status === 'past_due') return; var due = i.due_date ? ymd(new Date(i.due_date)) : today; addIn(bankDay(due > today ? due : today, plainFor(i.client_name) ? 3 : 2), 'inv', 'expected', 'Open invoices', num(i.balance), i.client_name, plainFor(i.client_name)); });
    if (P.booked !== false) o.visits.forEach(function (v) { var vd = ymd(new Date(v.start_at)); if (vd < today || v.invoice_id || !(num(v.price) > 0)) return; var pl = plainFor(v.client_name); addIn(bankDay(vd, pl ? 3 : 2), 'booked', 'estimate', 'Booked visits', num(v.price), v.client_name, pl); });
    // usual work not booked yet: Jobber holds the regular visits, but one-time cleans and new clients are added a week or two ahead.
    // Each week is expected to bill what the last 13 weeks billed on average; whatever its booked visits don't cover counts as usual work not booked yet.
    var trend = { week: 0, weeks: 0, cardShare: 1 }, trendGap = {};
    if (P.booked !== false && (o.billed || []).length) {
      var bFrom = dPlus(today, -91), billedSum = o.billed.reduce(function (t, x) { var d = x.issued_date ? ymd(new Date(x.issued_date)) : ''; return d >= bFrom && d < today ? t + num(x.total) : t; }, 0);
      var cp = 0, ap = 0; o.pay.forEach(function (p) { if (p.adjustment_type === 'REFUND') return; ap += num(p.amount); if (viaJobber(p.record_type)) cp += num(p.amount); });
      trend = { week: round(billedSum / 13), weeks: 13, cardShare: ap > 0 ? cp / ap : 1 };
      var bookedWk = {}; o.visits.forEach(function (v) { var vd = ymd(new Date(v.start_at)); if (vd < today || !(num(v.price) > 0)) return; var ws = dPlus(vd, -dDow(vd)); bookedWk[ws] = (bookedWk[ws] || 0) + num(v.price); });
      for (var tw = dPlus(today, -dDow(today)); dPlus(tw, 6) <= end; tw = dPlus(tw, 7)) {
        var lead = dBetween(today, dPlus(tw, 6)), ramp = lead < 7 ? 0 : lead < 21 ? 0.5 : 1, gap = Math.max(0, trend.week - (bookedWk[tw] || 0)) * ramp;
        if (gap < 1) continue; trendGap[tw] = gap;
        addIn(bankDay(dPlus(tw, 6), 2), 'trend', 'estimate', 'Usual work not booked yet', gap * trend.cardShare, '');
        if (trend.cardShare < 1) addIn(bankDay(dPlus(tw, 6), 3), 'trend', 'estimate', 'Usual work not booked yet', gap * (1 - trend.cardShare), '', true);
      }
    }
    Object.keys(ins).map(function (k) { return ins[k]; }).sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; }).forEach(function (g) {
      var net = g.plain ? g.gross : g.gross * feeK, h = g.plain ? 0 : Math.max(0, Math.min(capLeft, net * hold)); capLeft = round(capLeft - h); if (cap && !capOff && capLeft <= 0.005) capOff = g.d;
      put(g.d, g.kind, g.kind + (g.plain ? ':ck' : '') + ':' + g.d, g.name, net - h, g.cert, function () { return g.kind === 'payout' && seenLine('Jobber payouts', dPlus(g.d, -1)); },
        { n: g.n, who: g.what, gross: round(g.gross), held: round(h) }); });
    // ---- cleaner pay: each Sunday-to-Saturday week, paid on the pay day after it (or a week later) ----
    var E = {}; o.entries.forEach(function (e) { E[e.id] = e; });
    var rateFor = function (person, client) {
      var cr = (P.clientRates || []).filter(function (x) { return sameName(x.person, person) && x.client && String(client || '').toLowerCase().indexOf(String(x.client).toLowerCase()) >= 0; })[0];
      if (cr) return num(cr.rate); var r = (P.rates || {})[person]; return r === 0 || r ? num(r) : num(P.payRate); };
    var sched = function (v) { return v.end_at ? Math.max(0, (time(v.end_at) - time(v.start_at)) / 36e5) : 2; };
    var clocked = function (v, person) { return (v.time_entry_ids || []).map(function (id) { return E[id]; }).filter(function (e) { return e && e.user_name === person; })
      .reduce(function (t, e) { return t + (num(e.seconds) || (e.end_at ? (time(e.end_at) - time(e.start_at)) / 1000 : 0)); }, 0) / 3600; };
    var sH = 0, cH = 0, back56 = now.getTime() - 56 * DAY;   // clocked hours against scheduled hours on finished visits, for visits not yet worked
    o.visits.forEach(function (v) { if (v.all_day || !v.is_complete || time(v.start_at) < back56 || time(v.start_at) > now.getTime()) return; (v.assigned_names || []).forEach(function (p) { var c = clocked(v, p); if (c > 0) { cH += c; sH += sched(v); } }); });
    var factor = sH > 5 ? Math.min(1.5, Math.max(0.5, cH / sH)) : 1;
    // visits nobody is on yet still need a cleaner: count them at the usual rate (hours-weighted over the last 8 weeks)
    var rH = 0, rC = 0; o.visits.forEach(function (v) { var t = time(v.start_at); if (v.all_day || t < back56 || t > now.getTime()) return; (v.assigned_names || []).forEach(function (p) { var r = rateFor(p, v.client_name); if (r > 0) { var h = sched(v); rH += h; rC += h * r; } }); });
    var usualRate = rH > 5 ? rC / rH : num(P.payRate);
    var weekCost = function (sun) { var a = Date.parse(sun + 'T05:00:00Z'), b = a + 7 * DAY, cost = 0, hrs = 0;
      var open = 0;
      o.visits.forEach(function (v) { var t = time(v.start_at); if (v.all_day || t < a || t >= b) return;
        if (!(v.assigned_names || []).length) { if (num(v.price) > 0 && usualRate > 0) { var oh = sched(v) * factor; cost += oh * usualRate; hrs += oh; open++; } return; }
        (v.assigned_names || []).forEach(function (p) { var r = rateFor(p, v.client_name); if (!r) return; var h = clocked(v, p); if (!(h > 0)) h = sched(v) * factor; cost += h * r; hrs += h; }); });
      return { cost: cost, hrs: hrs, open: open }; };
    var payIdx = Math.max(0, FWD.indexOf(P.payDay)), lag = num(P.payLag) ? 1 : 0, payDate = function (sun) { return dPlus(sun, 7 + payIdx + 7 * lag); };
    var thisSun = ymd(startOfPayWeek(now)), ratio = 1, ratioWeeks = 0;
    if (through && (P.payroll == null || P.payroll === '')) {   // what was really paid against hours x rates, over the last 6 pay days the bank lines cover
      var firstVisit = o.visits.length ? ymd(new Date(o.visits[0].start_at)) : '9999', wks = [];
      for (var w = 1; w <= 30 && wks.length < 6; w++) { var sw = dPlus(thisSun, -7 * w); if (sw < firstVisit) break; if (payDate(sw) <= through) wks.push(sw); }
      if (wks.length >= 3) { var est = wks.reduce(function (t, x) { return t + weekCost(x).cost; }, 0), lo = dPlus(payDate(wks[wks.length - 1]), -1), hi = dPlus(payDate(wks[0]), 3);
        var paid = tx.reduce(function (t, x) { return x.direction === 'out' && x.grp === 'Cleaner pay' && x.date >= lo && x.date <= hi ? t + num(x.amount) : t; }, 0);
        if (est > 200 && paid > 0) { ratio = Math.min(1.6, Math.max(0.7, paid / est)); ratioWeeks = wks.length; } }
    }
    // the usual work not booked yet needs cleaners too: same share of the price as the booked visits over the next 8 weeks
    var bk = 0, bc = 0; for (var bw = dPlus(today, -dDow(today)), q = 0; q < 8; q++, bw = dPlus(bw, 7)) { var wcq = weekCost(bw), bp = o.visits.reduce(function (t, v) { var vd = ymd(new Date(v.start_at)); return vd >= bw && vd <= dPlus(bw, 6) && !v.all_day ? t + num(v.price) : t; }, 0); bk += bp; bc += wcq.cost * ratio; }
    var payShare = bk > 200 ? Math.min(0.7, Math.max(0.3, bc / bk)) : 0.45;
    var payItems = [];
    for (var sun = dPlus(thisSun, -7 * (lag + 2)); payDate(sun) <= end; sun = dPlus(sun, 7)) {
      var pdt = payDate(sun), wc = P.payroll == null || P.payroll === '' ? weekCost(sun) : null, amt = wc ? round(wc.cost * ratio + (trendGap[sun] || 0) * payShare) : num(P.payroll);
      var before = items.length;
      put(pdt, 'pay', 'pay:' + pdt, 'Cleaner pay', -amt, 'sure', function () { return seenLine('Cleaner pay', dPlus(pdt, -1), dPlus(pdt, 4)); }, { week: sun, hrs: wc ? Math.round(wc.hrs) : null, open: wc ? wc.open : 0 });
      if (items.length > before) payItems.push(items[items.length - 1]);
    }
    // ---- regular bills (from the bank lines), debt payments, owner pay, tax savings ----
    for (var m = from.slice(0, 7); m <= end.slice(0, 7); m = monthAdd(m, 1)) {
      var lastDay = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
      S.recurring.forEach(function (r) { var d = m + '-' + ('0' + Math.min(r.day, lastDay)).slice(-2); put(d, 'bill', 'bill:' + r.key + ':' + d, r.name, -r.usual, 'sure', function () { return r.last >= dPlus(d, -5); }, { grp: r.grp }); });
      o.debts.forEach(function (x) { if (x.payment_every !== 'month' || !(num(x.payment) > 0) || /jobber\s*capital/i.test(x.lender) || S.recurring.some(function (r) { return r.name.toLowerCase().indexOf(String(x.lender).toLowerCase()) >= 0; })) return;
        var d = m + '-' + ('0' + Math.min(parseInt(x.due_day, 10) || 1, lastDay)).slice(-2); put(d, 'debt', 'debt:' + x.id + ':' + d, x.lender, -num(x.payment), 'sure', function () { return false; }); });
    }
    var ownerAvg = 0;
    if (through) { var oa = dPlus(through, -55); ownerAvg = round(Math.max(0, tx.reduce(function (t, x) { return x.date >= oa && x.date <= through ? t + (x.grp === 'Owner pay & transfers' && x.direction === 'out' ? num(x.amount) : x.grp === 'Owner money in' && x.direction === 'in' ? -num(x.amount) : 0) : t; }, 0) / 8)); }
    var ownerWeek = P.ownerWeek == null || P.ownerWeek === '' ? ownerAvg : num(P.ownerWeek), oDays = (P.ownerDays && P.ownerDays.length ? P.ownerDays : ['Fri']).map(function (x) { return FWD.indexOf(x); }).filter(function (x) { return x >= 0; });
    for (var d = carryFrom; d <= end; d = dPlus(d, 1)) { var wd = dDow(d), ix = oDays.indexOf(wd);
      if (ix >= 0 && ownerWeek > 0) put(d, 'owner', 'owner:' + d, 'Owner pay', -ownerWeek / oDays.length, 'sure', function () { return seenLine('Owner pay & transfers', dPlus(d, -1), dPlus(d, 3)); });
      if (ix === 0 && num(P.taxWeek) > 0) put(d, 'tax', 'tax:' + d, 'Tax savings', -num(P.taxWeek), 'sure', function () { return false; });
      if (wd === 1) o.debts.forEach(function (x) { if (x.payment_every === 'week' && num(x.payment) > 0 && !/jobber\s*capital/i.test(x.lender)) put(d, 'debt', 'debt:' + x.id + ':' + d, x.lender, -num(x.payment), 'sure', function () { return false; }); }); }
    (P.items || []).forEach(function (it) { if (done['once:' + it.id] || it.d > end) return; var a = num(it.amount) * (it.dir === 'in' ? 1 : -1);
      items.push({ d: it.d < today ? today : it.d, was: it.d < today ? it.d : '', kind: 'once', key: 'once:' + it.id, id: it.id, name: it.name, amount: round(a), cert: 'sure' }); });
    // ---- everyday spending: the daily average of business costs that aren't regular bills or cleaner pay, last 60 days of bank lines ----
    var rk = {}; S.recurring.forEach(function (r) { rk[r.key] = 1; });
    var daily = through ? round(tx.reduce(function (t, x) { return x.direction === 'out' && COSTS.indexOf(x.grp) >= 0 && x.grp !== 'Cleaner pay' && x.category !== 'Car payment' && !rk[payKey(x)] && x.date > dPlus(through, -60) ? t + num(x.amount) : t; }, 0) / 60) : 0;
    var names = (function () { var p = {}, c = {}, lo = now.getTime() - 56 * DAY, hi = now.getTime() + 28 * DAY; Object.keys(P.rates || {}).forEach(function (k) { p[k] = 1; });
      o.visits.forEach(function (v) { var t = time(v.start_at); if (t < lo || t > hi) return; (v.assigned_names || []).forEach(function (n) { if (n) p[n] = 1; }); if (v.client_name) c[v.client_name] = 1; });
      return { people: Object.keys(p).sort(), clients: Object.keys(c).sort() }; })();
    // ---- walk the days ----
    items.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : a.amount - b.amount; });
    var by = {}; items.forEach(function (x) { (by[x.d] = by[x.d] || []).push(x); });
    var sure = start || 0, exp = start || 0, days = [];
    for (var i = 0; i < nDays; i++) { var di = dPlus(today, i); (by[di] || []).forEach(function (x) { exp += x.amount; if (x.cert === 'sure') sure += x.amount; }); sure -= daily; exp -= daily; days.push([round(sure), round(exp)]); }
    var low = function (n, k) { var b = 0; for (var j = 1; j < n; j++) if (days[j][k] < days[b][k]) b = j; return { d: dPlus(today, b), amount: days[b][k] }; };
    var nextPay = payItems.filter(function (x) { return x.d >= today; })[0] || null, np = nextPay ? dBetween(today, nextPay.d) : null;
    var cushion = P.cushion == null || P.cushion === '' ? (nextPay ? Math.abs(nextPay.amount) : 0) : num(P.cushion), dip = null;
    for (var j = 0; j < 90; j++) if (days[j][1] < cushion) { dip = { d: dPlus(today, j), amount: days[j][1], below0: days[j][1] < 0 }; break; }
    // ---- when it dips: what would help ----
    var upto = dip ? dip.d : dPlus(today, 30), inWin = function (k) { return items.filter(function (x) { return x.kind === k && x.d <= upto; }); };
    var chase = openInv.map(function (i) { var due = i.due_date ? ymd(new Date(i.due_date)) : ''; return { client: i.client_name || 'Client', number: i.invoice_number || '', amount: round(num(i.balance)), due: due, late: i.status === 'past_due' && due ? dBetween(due, today) : 0 }; })
      .sort(function (a, b) { return (b.late > 0) - (a.late > 0) || b.amount - a.amount || b.late - a.late; }).slice(0, 5);
    var pastDue = round(openInv.filter(function (i) { return i.status === 'past_due'; }).reduce(function (t, i) { return t + num(i.balance); }, 0));
    // safe to take this week: the owner pay already planned for the next 7 days, plus the room above the cushion at the lowest point in the next 30
    var l30 = low(30, 1), planned = round(-items.filter(function (x) { return x.kind === 'owner' && x.d <= dPlus(today, 6); }).reduce(function (t, x) { return t + x.amount; }, 0)), room = round(l30.amount - cushion);
    var safe = start == null ? null : { week: Math.max(0, round(planned + room)), planned: planned, room: room, low: l30 };
    // the monthly budget: the next 4 full months, from the same forecast
    var months = [], m0 = monthAdd(today.slice(0, 7), 1);
    for (var mk = 0; mk < 4; mk++) { var mm = monthAdd(m0, mk), ma = mm + '-01', mb = dPlus(monthAdd(mm, 1) + '-01', -1); if (mb > end) break;
      var M = { m: mm, in: 0, pay: 0, bills: 0, owner: 0, tax: 0, spend: round(daily * (dBetween(ma, mb) + 1)), held: 0, gross: 0 };
      items.forEach(function (x) { if (x.d < ma || x.d > mb) return; var k = x.kind;
        if (x.amount > 0) { M.in += x.amount; M.held += x.held || 0; if (k === 'booked' || k === 'trend') M.gross += x.gross || 0; }
        else if (k === 'pay') { M.pay -= x.amount; M.payN = (M.payN || 0) + 1; } else if (k === 'owner') M.owner -= x.amount; else if (k === 'tax') M.tax -= x.amount; else M.bills -= x.amount; });
      ['in', 'pay', 'bills', 'owner', 'tax', 'held', 'gross'].forEach(function (k) { M[k] = round(M[k]); });
      M.left = round(M.in - M.pay - M.bills - M.spend - M.owner - M.tax); M.price8 = round(M.gross * 0.08 * feeK); M.end = days[dBetween(today, mb)][1];
      months.push(M); }
    return { known: start != null, safe: safe, months: months, start: start, startAt: startAt || '', linked: linked, from: from, today: today, days: days, daily: daily, cushion: round(cushion), dip: dip,
      low30: low(30, 1), low30Sure: low(30, 0), lowAll: low(nDays, 1), end: end, trend: { week: trend.week, weeks: trend.weeks, payShare: Math.round(payShare * 100) }, nextPay: nextPay ? { d: nextPay.d, amount: -nextPay.amount, week: nextPay.week, hrs: nextPay.hrs, afterSure: days[np][0], afterExp: days[np][1] } : null,
      items: items.map(function (x) { return { d: x.d, was: x.was, kind: x.kind, key: x.key, id: x.id || '', name: x.name, amount: x.amount, cert: x.cert, n: x.n || 0, who: x.who || [], held: x.held || 0, week: x.week || '', hrs: x.hrs == null ? null : x.hrs, open: x.open || 0 }; }),
      help: { chase: chase, pastDue: pastDue, drafts: round(o.waiting.drafts), unbilled: round(o.waiting.unbilled), owner: round(-inWin('owner').reduce(function (t, x) { return t + x.amount; }, 0)),
        bills: inWin('bill').concat(inWin('debt')).sort(function (a, b) { return a.amount - b.amount; }).slice(0, 3).map(function (x) { return { d: x.d, name: x.name, amount: -x.amount }; }) },
      pay: { usualRate: Math.round(usualRate * 100) / 100, factor: Math.round(factor * 100) / 100, ratio: Math.round(ratio * 100) / 100, ratioWeeks: ratioWeeks, fixed: !(P.payroll == null || P.payroll === '') },
      owner: { week: round(ownerWeek), avg: ownerAvg, days: oDays.map(function (x) { return FWD[x]; }) }, capital: cap ? { lender: cap.lender, balance: num(cap.balance), since: capSince, held: capHeld, left: round(num(cap.balance) - capHeld), hold: num(P.holdPct), off: capOff } : null,
      bankThrough: through, stale: through ? dBetween(through, today) : null, people: names.people, clients: names.clients };
  }
  function planData(tx, set, debts, link, inv, ahead, past, entries, clients, pay, waiting, now, billed) {
    var S = spendData(tx, now), P = Object.assign({}, PLAN_DEFAULT, set || {}), mon = startOfWeek(now), today = ymd(now);
    var full = S.months.filter(function (m) { return !m.partial; }), L = full[full.length - 1] || null, Lp = full[full.length - 2] || null;
    var yr = S.ytd ? S.ytd.year : today.slice(0, 4), own = function (dir, g) { return round(tx.reduce(function (t, x) { return x.direction === dir && x.grp === g && x.date.slice(0, 4) === yr ? t + num(x.amount) : t; }, 0)); };
    // payroll: the average week of cleaner pay over the last 8 full weeks the bank data covers
    var endMon = S.through ? startOfWeek(new Date(S.through + 'T17:00:00Z')) : mon, weeks = [];
    for (var w = 1; w <= 8; w++) { var a = ymd(addDays(endMon, -7 * w)), b = ymd(addDays(endMon, -7 * (w - 1))); weeks.push(tx.reduce(function (t, x) { return x.direction === 'out' && x.grp === 'Cleaner pay' && x.date >= a && x.date < b ? t + num(x.amount) : t; }, 0)); }
    var payrollAvg = round(weeks.reduce(function (t, x) { return t + x; }, 0) / 8), payroll = P.payroll == null || P.payroll === '' ? payrollAvg : num(P.payroll);
    var debtList = debts.map(function (d) { return { id: d.id, lender: d.lender, kind: d.kind, original: d.original == null ? null : num(d.original), balance: num(d.balance), payment: d.payment == null ? null : num(d.payment), every: d.payment_every, dueDay: d.due_day, notes: d.notes, updated: d.updated_at }; });
    var FC = forecastData({ P: P, S: S, tx: tx, link: link, now: now, visits: ahead, entries: entries, pay: pay, inv: inv, debts: debts, waiting: waiting, billed: billed || [] });
    var pastDue = FC.help.pastDue, onWay = round(FC.items.filter(function (x) { return x.kind === 'payout'; }).reduce(function (t, x) { return t + x.amount; }, 0));
    // jobs that run over: hours on the clock times the pay rate, against 45% of the visit's price
    var secs = {}; entries.forEach(function (e) { secs[e.id] = num(e.seconds); });
    var jobs = {}; past.forEach(function (v) { var price = num(v.price), ids = v.time_entry_ids || []; if (!v.is_complete || price <= 0 || !ids.length) return;
      var hrs = ids.reduce(function (t, id) { return t + (secs[id] || 0); }, 0) / 3600; if (hrs <= 0) return;
      var k = (v.client_name || '') + '|' + (v.job_number || ''), j = jobs[k] = jobs[k] || { client: v.client_name || '', job: v.job_title || '', n: 0, price: 0, hours: 0 }; j.n++; j.price += price; j.hours += hrs; });
    var over = Object.keys(jobs).map(function (k) { var j = jobs[k], cost = j.hours * P.payRate, pct = cost / j.price; return { client: j.client, job: j.job, visits: j.n, price: round(j.price / j.n), hours: Math.round(j.hours / j.n * 10) / 10, pct: Math.round(pct * 100), overMonth: round((cost - 0.45 * j.price) / 2) }; })
      .filter(function (j) { return j.pct > 45 && j.overMonth > 0; }).sort(function (a, b) { return b.overMonth - a.overMonth; });
    // regular clients who stopped: came on a rhythm, nothing in 60 days, nothing booked
    var lost = clients.filter(function (c) { return !c.is_archived && c.every_days && c.every_days <= 35 && c.last_visit && !c.next_visit && now.getTime() - time(c.last_visit) > 60 * DAY && num(c.usual_price) > 0; })
      .map(function (c) { return { id: c.id, name: c.name || c.company_name || 'Client', phone: c.phone || '', last: c.last_visit, often: often(c.every_days, c.visits_year), price: num(c.usual_price), month: round(num(c.usual_price) * 30 / c.every_days) }; }).sort(function (a, b) { return b.month - a.month; });
    var lastMon = addDays(mon, -7), cashWeek = round(pay.reduce(function (t, p) { var x = time(p.entry_date); return x >= lastMon.getTime() && x < mon.getTime() ? t + (p.adjustment_type === 'REFUND' ? -1 : 1) * num(p.amount) : t; }, 0));
    var afford = L && Lp ? round((L.left + Lp.left) / 2 * (1 - P.taxPct / 100)) : null, took = L && Lp ? round((L.ownerTake + Lp.ownerTake) / 2) : null;
    var debtTotal = round(debtList.reduce(function (t, d) { return t + d.balance; }, 0)), NP = FC.nextPay, wk = dPlus(today, 7), LIM = limitsData(tx, S, P, now, afford);
    var inWeek = function (k) { return round(FC.items.filter(function (x) { return (k === 'in' ? x.amount > 0 : x.amount < 0) && x.d <= wk; }).reduce(function (t, x) { return t + Math.abs(x.amount); }, 0)); };
    var planLine = LAST && LAST.plan ? LAST.plan.map(function (g) { return g.name + ' ' + g.done + ' of ' + g.total; }).join(', ') : '';
    var note = ['Week of ' + shortDay(ymd(mon)), '', 'Came in last week: ' + usd(cashWeek) + ' from clients.', 'On the way to the bank from Jobber (after fees): ' + usd(onWay) + '.' + (pastDue ? ' Past due and not counted: ' + usd(pastDue) + '.' : ''),
      '', 'Next 7 days: about ' + usd(inWeek('in')) + ' in, ' + usd(inWeek('out')) + ' out.', NP ? '- Cleaner pay ' + shortDay(NP.d) + ': about ' + usd(NP.amount) + (FC.pay.fixed ? '' : ' (from the hours booked and clocked)') + '.' : '- No cleaner pay due.',
      '', !FC.known ? 'The checking balance isn\'t in the hub yet, so I can\'t say where it lands.' : 'Starting from ' + usd(FC.start) + ', the lowest checking gets in the next 30 days is ' + usd(FC.low30.amount) + ' on ' + shortDay(FC.low30.d) + '.',
      FC.known && NP ? 'After cleaner pay on ' + shortDay(NP.d) + ': about ' + usd(NP.afterExp) + ' in checking.' : null,
      FC.known && FC.dip ? 'Heads up: checking ' + (FC.dip.below0 ? 'goes below zero' : 'drops below the ' + usd(FC.cushion) + ' cushion') + ' on ' + shortDay(FC.dip.d) + ' (' + usd(FC.dip.amount) + ').' : null,
      L ? '' : null, L ? mName(L.m) + ': earned ' + usd(L.earned) + ', costs ' + usd(L.costs) + ', left over ' + usd(L.left) + '. Cleaner pay was ' + (L.cleanerPct == null ? 'n/a' : L.cleanerPct + '%') + ' of what came in (target: under 45%).' : null,
      debtTotal ? 'Debts: ' + usd(debtTotal) + ' in all.' : null, planLine ? 'Plan items done: ' + planLine + '.' : null].filter(function (x) { return x != null; }).join('\n');
    return { through: S.through || '', stale: S.staleDays || 0, numbers: P, payrollAvg: payrollAvg, linked: FC.linked, start: FC.start, startAt: FC.startAt, forecast: FC, limits: LIM, pastDue: pastDue,
      review: L ? { month: L.m, earned: L.earned, costs: L.costs, left: L.left, ownerTake: L.ownerTake, cleanerPct: L.cleanerPct, prev: Lp ? { month: Lp.m, earned: Lp.earned, costs: Lp.costs, left: Lp.left, ownerTake: Lp.ownerTake, cleanerPct: Lp.cleanerPct } : null } : null,
      margin: S.months.slice(-4).map(function (m) { return { m: m.m, pct: m.cleanerPct, partial: m.partial }; }), afford: afford, took: took,
      owner: { year: yr, out: own('out', 'Owner pay & transfers'), back: own('in', 'Owner money in'), irs: own('out', 'Taxes (IRS)') }, debts: debtList, debtTotal: debtTotal,
      over: over.slice(0, 15), overTotal: round(over.reduce(function (t, j) { return t + j.overMonth; }, 0)), lost: lost.slice(0, 25), lostTotal: round(lost.reduce(function (t, c) { return t + c.month; }, 0)), lostCount: lost.length, note: note };
  }
  /* ---------- monthly limits: what each kind of spending may use this month, how much is used, in plain words ---------- */
  var LIMIT_OWNER = '_owner';
  function limitsData(tx, S, P, now, afford) {
    var today = ymd(now), ym = today.slice(0, 7), through = S.through || '', covered = through >= ym + '-01', dim = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate(), dayN = +today.slice(8, 10);
    var lims = P.limits || {}, keys = {}, thisM = function (t) { return t.date.slice(0, 7) === ym; };
    var prev = [1, 2, 3].map(function (i) { return monthAdd(ym, -i); }).filter(function (m) { return tx.some(function (t) { return t.date.slice(0, 7) === m; }); });
    tx.forEach(function (t) { if (t.direction === 'out' && COSTS.indexOf(t.grp) >= 0 && t.grp !== 'Cleaner pay' && prev.indexOf(t.date.slice(0, 7)) >= 0) keys[t.grp] = 1; });
    Object.keys(lims).forEach(function (k) { if (k !== LIMIT_OWNER) keys[k] = 1; });
    var spentIn = function (k, inM) { return round(tx.reduce(function (s, t) { if (!inM(t)) return s; if (k === LIMIT_OWNER) return s + (t.grp === 'Owner pay & transfers' && t.direction === 'out' ? num(t.amount) : t.grp === 'Owner money in' && t.direction === 'in' ? -num(t.amount) : 0); return t.direction === 'out' && t.grp === k ? s + num(t.amount) : s; }, 0)); };
    var up25 = function (x) { return Math.ceil(x / 25) * 25; };
    var rows = [LIMIT_OWNER].concat(Object.keys(keys).sort()).map(function (k) {
      var avg = prev.length ? prev.reduce(function (s, m) { return s + spentIn(k, function (t) { return t.date.slice(0, 7) === m; }); }, 0) / prev.length : 0;
      var suggest = k === LIMIT_OWNER ? (afford != null ? Math.max(0, Math.floor(afford / 50) * 50) : up25(avg)) : up25(avg);
      var limit = lims[k] === 0 || lims[k] ? num(lims[k]) : null, spent = covered ? spentIn(k, thisM) : 0, pct = limit ? Math.round(spent / limit * 100) : null;
      var status = limit == null ? 'none' : spent >= limit ? 'over' : spent >= 0.8 * limit ? 'near' : spent > limit * dayN / dim * 1.25 && dayN < dim - 3 ? 'fast' : 'ok';
      return { key: k, name: k === LIMIT_OWNER ? 'Owner pay' : k, limit: limit, suggest: suggest, usual: round(avg), spent: spent, left: limit == null ? null : round(limit - spent), pct: pct, status: status,
        pace: limit == null || !covered || dayN < 5 ? null : round(spent / dayN * dim) };
    }).filter(function (r) { return r.limit != null || r.usual > 0 || r.key === LIMIT_OWNER; });
    var M = S.months.filter(function (m) { return m.m === ym; })[0];
    return { month: ym, covered: covered, through: through, daysLeft: dim - dayN + 1, rows: rows, set: rows.some(function (r) { return r.limit != null; }),
      cleaner: { pct: covered && M ? M.cleanerPct : null, target: num(P.cleanerTarget || 45) } };
  }
  function pages(q) { var all = [], go = function (from) { return q().range(from, from + 999).then(function (r) { var rows = saved(r) || []; all = all.concat(rows); return rows.length === 1000 && from < 9000 ? go(from + 1000) : all; }); }; return go(0); }
  function loadPlan() {
    var now = new Date(), today0 = localMidnight(ymd(now)), iso = function (d) { return d.toISOString(); }, back = addDays(today0, -60), vBack = addDays(today0, -100);
    return Promise.all([loadTx(), ask(sb.from('money_settings').select('value').eq('key', 'plan').limit(1), 'The plan\'s numbers'), ask(sb.from('debts').select('*').eq('active', true).order('balance', { ascending: false }).limit(200), 'Debts'), ask(sb.rpc('bank_link_status'), 'The bank link'),
      ask(sb.from('jobber_invoices').select('id,invoice_number,client_name,status,balance,due_date').in('status', ['awaiting_payment', 'sent_not_due', 'past_due']).gt('balance', 0.005).limit(1000), 'Invoices'),
      pages(function () { return sb.from('jobber_visits').select('id,start_at,end_at,all_day,price,assigned_names,client_name,job_number,job_title,is_complete,time_entry_ids,invoice_id').gte('start_at', iso(vBack)).lt('start_at', iso(addDays(today0, FC_DAYS))).order('start_at'); }),
      pages(function () { return sb.from('jobber_time_entries').select('id,seconds,start_at,end_at,user_name').gte('start_at', iso(addDays(vBack, -1))).order('start_at'); }),
      ask(sb.rpc('hub_clients'), 'Clients'),
      ask(sb.from('jobber_payments').select('record_type,adjustment_type,amount,entry_date,client_name').in('adjustment_type', ['PAYMENT', 'DEPOSIT', 'REFUND']).gte('entry_date', iso(addDays(today0, -120))).limit(2000), 'Payments'),
      ask(sb.from('jobber_invoices').select('total').eq('status', 'draft').limit(1000), 'Draft invoices'),
      ask(sb.from('jobber_jobs').select('done_uninvoiced_total').gt('done_uninvoiced_total', 0.005).not('status', 'eq', 'archived').limit(1000), 'Jobs to invoice'),
      ask(sb.from('jobber_invoices').select('total,issued_date,status').not('status', 'eq', 'draft').gte('issued_date', iso(addDays(today0, -98))).limit(2000), 'Invoices sent')])
      .then(function (r) {
        var V = r[5], past = V.filter(function (v) { var t = time(v.start_at); return t >= back.getTime() && t < today0.getTime(); });
        var waiting = { drafts: r[9].reduce(function (t, x) { return t + num(x.total); }, 0), unbilled: r[10].reduce(function (t, x) { return t + num(x.done_uninvoiced_total); }, 0) };
        return planData(r[0], (r[1][0] || {}).value, r[2], r[3][0] || null, r[4], V, past, r[6], r[7], r[8], waiting, now, r[11]); });
  }
  /* Job timing: how long each job was scheduled for against how long people were actually on site, over the last 8 weeks. */
  function jobHours() {
    var now = new Date(), today0 = localMidnight(ymd(now)), from = addDays(today0, -56), iso = function (d) { return d.toISOString(); };
    return Promise.all([pages(function () { return sb.from('jobber_visits').select('id,start_at,end_at,all_day,is_complete,client_name,job_number,job_title,job_web_uri,price,time_entry_ids').gte('start_at', iso(from)).lt('start_at', iso(now)).order('start_at'); }),
      pages(function () { return sb.from('jobber_time_entries').select('id,start_at,end_at,seconds,ticking,user_name').gte('start_at', iso(addDays(from, -1))).order('start_at'); })]).then(function (r) {
      var E = {}, skipped = 0, jobs = {}; r[1].forEach(function (e) { E[e.id] = e; });
      r[0].forEach(function (v) {
        if (!v.is_complete || v.all_day || !v.end_at) return;
        var k = String(v.job_number || v.client_name), j = jobs[k] = jobs[k] || { num: v.job_number, client: v.client_name || '', title: v.job_title || '', url: v.job_web_uri || '', list: [], price: 0, labor: 0, crew: 0, visits: 0 };
        j.visits++;
        var es = (v.time_entry_ids || []).map(function (id) { return E[id]; }).filter(Boolean), good = es.filter(function (e) { return e.end_at && !e.ticking; }); skipped += es.length - good.length;
        if (!good.length) return;
        var a = Math.min.apply(null, good.map(function (e) { return time(e.start_at); })), b = Math.max.apply(null, good.map(function (e) { return time(e.end_at); })), who = {};
        good.forEach(function (e) { who[e.user_name || '?'] = 1; j.labor += (num(e.seconds) || (time(e.end_at) - time(e.start_at)) / 1000) / 3600; });
        var c = Object.keys(who).length; j.crew += c; j.price += num(v.price);
        j.list.push({ d: ymd(new Date(v.start_at)), s: Math.round((time(v.end_at) - time(v.start_at)) / 36e3) / 100, o: Math.round((b - a) / 36e3) / 100, c: c });
      });
      var rows = [], noTime = 0;
      Object.keys(jobs).forEach(function (k) { var j = jobs[k], n = j.list.length; if (!n) { noTime++; return; }
        var sched = j.list.reduce(function (t, x) { return t + x.s; }, 0) / n, onsite = j.list.reduce(function (t, x) { return t + x.o; }, 0) / n, diff = Math.round((onsite - sched) * 60), off = sched ? Math.abs(onsite - sched) / sched : 0;
        rows.push({ num: j.num, client: j.client, title: j.title, url: j.url, sched: Math.round(sched * 100) / 100, onsite: Math.round(onsite * 100) / 100, diffMin: diff, totalMin: Math.round(j.list.reduce(function (t, x) { return t + (x.o - x.s) * 60; }, 0)), logged: n,
          labor: Math.round(j.labor / n * 10) / 10, crew: Math.round(j.crew / n * 10) / 10, rate: j.labor > 0 && j.price > 0 ? Math.round(j.price / j.labor) : 0, flag: Math.abs(diff) >= 15 && off >= 0.15 ? (diff > 0 ? 'Runs long' : 'Runs short') : '', list: j.list }); });
      var long = rows.filter(function (x) { return x.flag === 'Runs long'; });
      return { weeks: 8, rows: rows, jobs: rows.length, long: long.length, short: rows.filter(function (x) { return x.flag === 'Runs short'; }).length, longMin: long.reduce(function (t, x) { return t + x.totalMin; }, 0), noTime: noTime, skipped: skipped, target: 0, partial: false };
    });
  }
  /* ---------- reaching out to clients. The hub never sends anything: it lines up who to text and what to say, and a person sends it from their own phone. ---------- */
  var MSG = {
    review: 'Hi {name}, it\'s {me} from Sage Grove Housekeeping. Thank you for having us! How did we do? It takes a minute: {link}',
    reengage: 'Hi {name}, it\'s {me} from Sage Grove Housekeeping. It\'s been a little while since your last clean. Want us to get you on the schedule? Just reply here.',
  };
  function refCode() { var a = new Uint8Array(6); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function smsLink(phone, text) { var d = String(phone || '').replace(/\D/g, ''); if (d.length === 10) d = '1' + d; return d.length >= 11 ? 'sms:+' + d + '?&body=' + encodeURIComponent(text) : ''; }
  function firstName(n) { n = String(n || '').trim(); var w = n.split(/\s+/); return !n || w.length > 3 || /\b(llc|inc|office|dental|realty|company|co\.?|church|school|town|city|the)\b/i.test(n) ? 'there' : w[0]; }
  function outreachData(fresh, clients, log, fb, now) {
    var base = location.origin + location.pathname.replace(/[^\/]*$/, '') + 'feedback/', me = (ME && ME.name) || 'the team';
    var last = {}; log.forEach(function (o) { var k = o.kind + '|' + o.client_id; if (!last[k] || o.at > last[k]) last[k] = o.at; });
    var names = {}; TEAM.forEach(function (p) { names[p.id] = p.name; });
    var row = function (kind, id, name, phone, extra) { var ref = refCode(), text = MSG[kind].replace('{name}', firstName(name)).replace('{me}', me).replace('{link}', base + '?r=' + ref), asked = last[kind + '|' + id] || '';
      return Object.assign({ id: id, name: name || 'Client', phone: phone || '', kind: kind, ref: ref, text: text, sms: smsLink(phone, text), asked: asked }, extra); };
    var review = fresh.filter(function (c) { return time(c.first_clean) < now.getTime() - 2 * 36e5; }).map(function (c) { return row('review', c.client_id, c.name, c.phone, { first: c.first_clean, cleans: num(c.cleans) }); });
    var quiet = clients.filter(function (c) { var t = time(c.last_visit); return !c.is_archived && !c.is_lead && t && !c.next_visit && now.getTime() - t > 60 * DAY && now.getTime() - t < 400 * DAY; })
      .map(function (c) { return row('reengage', c.id, c.name || c.company_name, c.phone, { last: c.last_visit, often: often(c.every_days, c.visits_year), price: c.usual_price == null ? null : num(c.usual_price), regular: !!(c.every_days && c.every_days <= 35) }); })
      .sort(function (a, b) { return (b.regular - a.regular) || time(b.last) - time(a.last); });
    var recent = function (r, days) { return r.asked && now.getTime() - time(r.asked) < days * DAY; };
    return { review: review.filter(function (r) { return !r.asked; }), reviewAsked: review.filter(function (r) { return r.asked; }).length, quiet: quiet.filter(function (r) { return !recent(r, 90); }).slice(0, 60), quietAsked: quiet.filter(function (r) { return recent(r, 90); }).length,
      texted: log.filter(function (o) { return now.getTime() - time(o.at) < 14 * DAY; }).sort(function (a, b) { return time(b.at) - time(a.at); }).slice(0, 40).map(function (o) { return { id: o.id, name: o.client_name || 'Client', kind: o.kind, at: o.at, by: names[o.by] || '' }; }),
      feedback: fb.map(function (f) { return { id: f.id, at: f.at, client: f.client_name || f.name || 'Someone', name: f.name, rating: f.rating, comments: f.comments, shareOk: f.share_ok, seen: f.seen }; }), unseen: fb.filter(function (f) { return !f.seen; }).length, page: base };
  }
  function loadOutreach() {
    var now = new Date();
    return Promise.all([ask(sb.rpc('hub_new_clients', { p_days: 30 }), 'New clients'), ask(sb.rpc('hub_clients'), 'Clients'), ask(sb.from('outreach').select('id,client_id,client_name,kind,at,by').gte('at', new Date(now.getTime() - 200 * DAY).toISOString()).limit(5000), 'Outreach'),
      ask(sb.from('feedback').select('*').order('at', { ascending: false }).limit(100), 'Feedback')]).then(function (r) { return outreachData(r[0], r[1], r[2], r[3], now); });
  }
  var OUTFN = {
    getOutreach: function () { return loadOutreach().then(JSON.stringify); },
    /* Note that someone was texted (the person tapped Text). The ref ties any feedback back to this client. */
    logOutreach: function (clientId, name, kind, ref) { return sb.from('outreach').insert({ client_id: String(clientId), client_name: clean(name, 120), kind: kind === 'review' ? 'review' : 'reengage', ref: String(ref), by: ME && ME.id }).select('id').then(function (r) { saved(r); return '{"ok":true}'; }); },
    /* The text wasn't sent after all: take the mark back so the client shows on the list again. */
    undoOutreach: function (id) { return sb.from('outreach').delete().eq('id', String(id)).select('id').then(function (r) { saved(r, 'That mark was already taken back.'); }).then(OUTFN.getOutreach); },
    seeFeedback: function () { return sb.from('feedback').update({ seen: true }).eq('seen', false).select('id').then(function (r) { saved(r); return '{"ok":true}'; }); },
  };
  /* Hot zones: what's different about a client's home. The office team writes them; cleaners see them on their own jobs. */
  var HOT_TAGS = ['every', 'skip', 'careful', 'access', 'products', 'pets', 'other'];
  var HOTFN = {
    addHot: function (clientId, name, tag, note) {
      note = clean(note, 160); if (!note) throw new Error('Type the note first.');
      return sb.from('client_hot').insert({ client_id: String(clientId), client_name: clean(name, 120), tag: HOT_TAGS.indexOf(tag) >= 0 ? tag : 'other', note: note }).select('id').then(function (r) { saved(r); }).then(fresh);
    },
    removeHot: function (id) { return sb.from('client_hot').update({ active: false }).eq('id', String(id)).select('id').then(function (r) { saved(r, 'That note was already removed.'); }).then(fresh); },
  };
  /* What the phone notifications and the bell read about money: the forecast's low point, safe to take, and each limit. Saved whenever the plan is worked out. */
  function watchData(p) {
    var F = p.forecast, L = p.limits;
    return { known: F.known, cushion: F.cushion, dip: F.dip ? { d: F.dip.d, amount: F.dip.amount } : null, low30: F.low30, safe: F.safe ? F.safe.week : null, planned: F.safe ? F.safe.planned : null,
      nextPay: F.nextPay ? { d: F.nextPay.d, amount: F.nextPay.amount } : null, month: L.month, covered: L.covered,
      limits: L.rows.filter(function (r) { return r.limit != null; }).map(function (r) { return { key: r.key, name: r.name, limit: r.limit, spent: r.spent, status: r.status }; }) };
  }
  function saveWatch(p) { if (!ME || ['owner', 'bookkeeper'].indexOf(ME.role) < 0) return; sb.from('money_watch').upsert({ id: true, at: new Date().toISOString(), data: watchData(p) }, { onConflict: 'id' }).select('id').then(function () {}, function () {}); }
  /* Change part of the plan's saved numbers, keeping the rest. Read fresh first, so two people's changes don't undo each other. */
  function savePlanValue(patch) {
    return sb.from('money_settings').select('value').eq('key', 'plan').limit(1).then(function (r) {
      var v = Object.assign({}, ((saved(r) || [])[0] || {}).value || {}, typeof patch === 'function' ? patch(((r.data || [])[0] || {}).value || {}) : patch);
      return sb.from('money_settings').upsert({ key: 'plan', value: v, updated_by: ME && ME.id }, { onConflict: 'key' }).select('key'); }).then(function (r) { saved(r); }).then(PLANFN.getPlan);
  }
  function numIn(v, lo, hi, what, blank) { if (v === '' || v == null) { if (blank) return null; throw new Error(what + ' needs a number.'); } var x = Number(String(v).replace(/[$,%\s]/g, '')); if (isNaN(x) || x < lo || x > hi) throw new Error(what + ' should be between ' + lo + ' and ' + hi + '.'); return Math.round(x * 100) / 100; }
  var PLANFN = {
    getJobHours: function () { return jobHours().then(JSON.stringify); },
    getPlan: function () { return loadPlan().then(function (p) { saveWatch(p); return JSON.stringify(p); }); },
    /* Keep the money check the phone notifications read up to date: rework it in the background if it's more than 18 hours old. */
    refreshWatch: function () {
      if (!ME || ['owner', 'bookkeeper'].indexOf(ME.role) < 0) return Promise.resolve('{}');
      return sb.from('money_watch').select('at').limit(1).then(function (r) { var w = (r.data || [])[0]; if (w && Date.now() - time(w.at) < 18 * 36e5) return '{}'; return PLANFN.getPlan().then(function () { return '{"refreshed":true}'; }); });
    },
    savePlanNumbers: function (f) {
      f = f || {};
      var v = { payRate: numIn(f.payRate, 10, 80, 'The pay rate'), taxPct: numIn(f.taxPct, 0, 50, 'The tax set-aside'), payroll: numIn(f.payroll, 0, 50000, 'Weekly cleaner pay', true), balance: numIn(f.balance, -100000, 1000000, 'The bank balance', true) };
      v.balanceAt = v.balance == null ? '' : new Date().toISOString();
      return savePlanValue(v);
    },
    /* The forecast's settings: cushion, pay day and timing, owner pay, tax savings, Jobber's card fee and Capital hold, booked visits. */
    saveForecast: function (f) {
      f = f || {}; var days = [].concat(f.ownerDays || []).filter(function (d) { return FWD.indexOf(d) >= 0; });
      var v = { cushion: numIn(f.cushion, 0, 1000000, 'The cushion', true), payDay: FWD.indexOf(f.payDay) >= 0 ? f.payDay : 'Tue', payLag: Number(f.payLag) === 1 ? 1 : 0,
        ownerWeek: numIn(f.ownerWeek, 0, 50000, 'Owner pay a week', true), ownerDays: days.length ? days : ['Fri'], taxWeek: numIn(f.taxWeek, 0, 20000, 'Tax savings a week', true) || 0,
        feePct: numIn(f.feePct, 0, 10, 'The card fee'), holdPct: numIn(f.holdPct, 0, 50, 'The Jobber Capital hold'), booked: f.booked !== false };
      return savePlanValue(v);
    },
    /* Pay rates: one per person (blank uses the usual rate, 0 for someone not paid by the hour), and a rate for one person at one client. */
    saveRates: function (f) {
      f = f || {}; var rates = {}, list = [];
      Object.keys(f.rates || {}).slice(0, 60).forEach(function (k) { var name = clean(k, 120), x = f.rates[k]; if (!name || x === '' || x == null) return; rates[name] = numIn(x, 0, 150, 'The rate for ' + name); });
      [].concat(f.clientRates || []).slice(0, 20).forEach(function (x) { var person = clean(x && x.person, 120), client = clean(x && x.client, 120); if (!person && !client) return;
        if (!person || !client) throw new Error('A client rate needs both the person and the client.'); list.push({ person: person, client: client, rate: numIn(x.rate, 0, 150, 'The rate for ' + person + ' at ' + client) }); });
      return savePlanValue({ rates: rates, clientRates: list });
    },
    /* Change any of the plan's numbers and settings at once, keeping everything not named. Used by A.I.V.A.; the same checks as the screens. */
    patchPlan: function (f) {
      f = f || {}; var has = function (k) { return Object.prototype.hasOwnProperty.call(f, k); }, v = {}, blank = function (x) { return x === '' || x == null; };
      if (has('payRate')) v.payRate = numIn(f.payRate, 10, 80, 'The pay rate');
      if (has('taxPct')) v.taxPct = numIn(f.taxPct, 0, 50, 'The tax set-aside');
      if (has('payroll')) v.payroll = numIn(f.payroll, 0, 50000, 'Weekly cleaner pay', true);
      if (has('balance')) { v.balance = numIn(f.balance, -100000, 1000000, 'The bank balance', true); v.balanceAt = v.balance == null ? '' : new Date().toISOString(); }
      if (has('cushion')) v.cushion = numIn(f.cushion, 0, 1000000, 'The cushion', true);
      if (has('payDay')) { if (FWD.indexOf(f.payDay) < 0) throw new Error('The pay day is Sun, Mon, Tue, Wed, Thu, Fri or Sat.'); v.payDay = f.payDay; }
      if (has('payLag')) v.payLag = Number(f.payLag) === 1 ? 1 : 0;
      if (has('ownerWeek')) v.ownerWeek = numIn(f.ownerWeek, 0, 50000, 'Owner pay a week', true);
      if (has('ownerDays')) { var od = [].concat(f.ownerDays || []).filter(function (d) { return FWD.indexOf(d) >= 0; }); if (!od.length) throw new Error('Pick at least one day for owner pay.'); v.ownerDays = od; }
      if (has('taxWeek')) v.taxWeek = numIn(f.taxWeek, 0, 20000, 'Tax savings a week', true) || 0;
      if (has('feePct')) v.feePct = numIn(f.feePct, 0, 10, 'The card fee');
      if (has('holdPct')) v.holdPct = numIn(f.holdPct, 0, 50, 'The Jobber Capital hold');
      if (has('booked')) v.booked = f.booked !== false;
      if (has('cleanerTarget')) v.cleanerTarget = numIn(f.cleanerTarget, 10, 90, 'The cleaner pay target');
      var lim = has('limits') && f.limits && typeof f.limits === 'object' ? f.limits : null, rates = has('rates') && f.rates && typeof f.rates === 'object' ? f.rates : null, cr = null;
      if (has('clientRates')) { cr = []; [].concat(f.clientRates || []).slice(0, 20).forEach(function (x) { var person = clean(x && x.person, 120), client = clean(x && x.client, 120); if (!person && !client) return;
        if (!person || !client) throw new Error('A client rate needs both the person and the client.'); cr.push({ person: person, client: client, rate: numIn(x.rate, 0, 150, 'The rate for ' + person + ' at ' + client) }); }); }
      var limOut = {}, rateOut = {};
      if (lim) Object.keys(lim).slice(0, 30).forEach(function (k) { var key = k === LIMIT_OWNER || /^owner/i.test(k) ? LIMIT_OWNER : clean(k, 60); limOut[key] = blank(lim[k]) ? null : numIn(lim[k], 0, 500000, 'The limit for ' + k); });
      if (rates) Object.keys(rates).slice(0, 60).forEach(function (k) { var name = clean(k, 120); if (name) rateOut[name] = blank(rates[k]) ? null : numIn(rates[k], 0, 150, 'The rate for ' + name); });
      if (!Object.keys(v).length && !lim && !rates && !cr) throw new Error('Nothing to change.');
      return savePlanValue(function (cur) {
        var out = Object.assign({}, v), merge = function (base, add) { var m = Object.assign({}, base || {}); Object.keys(add).forEach(function (k) { if (add[k] == null) delete m[k]; else m[k] = add[k]; }); return m; };
        if (lim) out.limits = merge(cur.limits, limOut); if (rates) out.rates = merge(cur.rates, rateOut); if (cr) out.clientRates = cr; return out; });
    },
    /* Monthly limits: a dollar limit for owner pay and each kind of spending (blank: no limit), and the cleaner pay target as a share of what came in. */
    saveLimits: function (f) {
      f = f || {}; var lim = {};
      Object.keys(f.limits || {}).slice(0, 30).forEach(function (k) { var key = k === LIMIT_OWNER ? k : clean(k, 60), x = f.limits[k]; if (!key || x === '' || x == null) return; lim[key] = numIn(x, 0, 500000, 'The limit for ' + (key === LIMIT_OWNER ? 'owner pay' : key)); });
      return savePlanValue({ limits: lim, cleanerTarget: numIn(f.cleanerTarget == null || f.cleanerTarget === '' ? 45 : f.cleanerTarget, 10, 90, 'The cleaner pay target') });
    },
    /* One-time money in or out (a refund owed, a repair). It counts on its day, and on today if its day passed and it's still on the list. */
    addForecastItem: function (f) {
      f = f || {}; var name = clean(f.name, 80), d = String(f.d || ''), today = ymd(new Date());
      if (!name) throw new Error('Say what it is.'); if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d < dPlus(today, -30) || d > dPlus(today, FC_DAYS - 1)) throw new Error('Pick a date in the next two years.');
      var item = { id: refCode(), name: name, d: d, amount: numIn(f.amount, 0.01, 1000000, 'The amount'), dir: f.dir === 'in' ? 'in' : 'out' };
      return savePlanValue(function (cur) { var list = (cur.items || []).slice(-59); list.push(item); return { items: list }; });
    },
    removeForecastItem: function (id) { return savePlanValue(function (cur) { return { items: (cur.items || []).filter(function (x) { return x.id !== String(id); }) }; }); },
    /* "It's paid": something the forecast counted today because the bank hadn't shown it. Dropped from then on. */
    markForecastPaid: function (key) {
      key = String(key || ''); if (!/^(bill|pay|owner|tax|debt|payout|inv|booked|trend):/.test(key) || key.length > 200) throw new Error('That item can\'t be marked.');
      var cut = dPlus(ymd(new Date()), -60);
      return savePlanValue(function (cur) { var list = (cur.done || []).filter(function (k) { var m = /(\d{4}-\d{2}-\d{2})$/.exec(k); return !m || m[1] >= cut; }); if (list.indexOf(key) < 0) list.push(key); return { done: list.slice(-300) }; });
    },
    saveDebt: function (f) {
      f = f || {}; var m = function (v, what, blank) { if (v === '' || v == null) { if (blank) return null; throw new Error(what + ' needs an amount.'); } var x = Math.round(Number(String(v).replace(/[$,\s]/g, '')) * 100) / 100; if (isNaN(x) || x < 0) throw new Error(what + ' should be a dollar amount.'); return x; };
      var row = { lender: clean(f.lender, 120), kind: clean(f.kind, 60), original: m(f.original, 'The original amount', true), balance: m(f.balance, 'What\'s still owed'), payment: m(f.payment, 'The payment', true), payment_every: ['week', 'month', 'none'].indexOf(f.every) >= 0 ? f.every : 'month', due_day: clean(f.dueDay, 40), notes: clean(f.notes, 500) };
      if (!row.lender) throw new Error('Say who it\'s owed to.');
      if (f.remove) row = { active: false };
      var go = f.id ? sb.from('debts').update(row).eq('id', String(f.id)).select('id') : sb.from('debts').insert(row).select('id');
      return go.then(function (r) { saved(r, 'That debt isn\'t on the list any more.'); }).then(PLANFN.getPlan);
    },
  };

  /* "I reminded them" on Who owes: a note that the office reminded a client. It records only; it sends nothing. */
  var REMIND = {
    logReminder: function (key, name, note) {
      key = clean(key, 200); if (!key) throw new Error('That client isn\'t on the list any more.');
      return sb.from('payment_reminders').insert({ client_key: key, client_name: clean(name, 200), note: clean(note, 300) || 'Reminded', by: ME && ME.id }).select('id')
        .then(function (r) { saved(r, 'That didn\'t save. Try again.'); }).then(fresh);
    },
  };

  /* The page calls these by name, as it did on the old hub. Anything not moved over yet says so plainly. */
  var LATER = { importSupplies: 'Importing from the old sheet (already done)', submitExpense: 'Expenses', setExpenseStatus: 'Expenses', installUpdate: 'Updates' };
  window.HUBCALL = function (fn) {
    if (fn === 'getHubData' || fn === 'refreshNow') return buildData().then(function (d) { return JSON.stringify(d); }).catch(function (e) {
      if (e && e.code === 'not-on-list') { gate('nolist'); throw new Error('This email isn\'t on the hub\'s list.'); }
      if (/JWT|token|401|not authenticated/i.test(String(e && e.message))) { gate('email'); }
      throw e;
    });
    var doer = SUPPLY[fn] || TODO[fn] || SPEND[fn] || CLIENT[fn] || NOTICE[fn] || ASSIST[fn] || PUSH[fn] || TEAMFN[fn] || BANKLINK[fn] || PLANFN[fn] || OUTFN[fn] || HOTFN[fn] || REMIND[fn];
    if (doer) { try { return Promise.resolve(doer.apply(null, arguments[1] || [])); } catch (e) { return Promise.reject(e); } }
    return Promise.reject(new Error((LATER[fn] || 'That') + ' hasn\'t moved to the new hub yet. Use the old hub for it for now.'));
  };

  /* ---------- sign-in: a 6-digit code by email, no password ---------- */
  var ready = null, email = '';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function el(id) { return document.getElementById(id); }
  function gate(step, msg) {
    var g = el('gate'); if (!g) return;
    if (!step) { g.hidden = true; g.innerHTML = ''; document.body.classList.remove('gated'); return; }
    document.body.classList.add('gated'); g.hidden = false;
    var logo = document.querySelector('.tp-brand img');
    var head = '<div class="gatebox glass pad"><div class="gatelogo"><img alt="Sage Grove Housekeeping" src="' + (logo ? logo.src : '') + '"></div>';
    var err = '<div class="tp-err" id="gErr" role="alert"' + (msg ? '' : ' hidden') + '>' + esc(msg || '') + '</div>';
    if (step === 'wait') g.innerHTML = head + '<p class="gatep">Opening the hub…</p></div>';
    else if (step === 'email') g.innerHTML = head + '<h2 class="gateh">Sign in</h2><p class="gatep">Type your email and we\'ll send you a 6-digit code. No password.</p>' +
      '<form id="gForm" novalidate><label class="tp-label" for="gEmail">Email</label><input class="tp-input" id="gEmail" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" value="' + esc(email) + '">' + err +
      '<div class="acts"><button type="submit" class="tp-btn tp-block" id="gGo">Send my code</button></div></form></div>';
    else if (step === 'code') g.innerHTML = head + '<h2 class="gateh">Check your email</h2><p class="gatep">We sent an email to <b>' + esc(email) + '</b>. Type the 6-digit code from it here. It can take a minute. Look in spam too.</p>' +
      '<form id="gForm" novalidate><label class="tp-label" for="gCode">Code</label><input class="tp-input gcode" id="gCode" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="000000">' + err +
      '<div class="acts"><button type="submit" class="tp-btn tp-block" id="gGo">Sign in</button></div>' +
      '<div class="gatelinks"><button type="button" id="gAgain">Send a new code</button><button type="button" id="gBack">Different email</button></div></form></div>';
    else if (step === 'nolist') g.innerHTML = head + '<h2 class="gateh">Not on the list yet</h2><p class="gatep">You\'re signed in' + (email ? ' as <b>' + esc(email) + '</b>' : '') + ', but this email isn\'t on the Sage Grove Hub list. Ask the owner to add it, then come back.</p>' +
      '<div class="acts"><button type="button" class="tp-btn tp-ghost tp-block" id="gOut">Sign out</button></div></div>';
    var f = el('gForm'); if (f) f.addEventListener('submit', function (ev) { ev.preventDefault(); step === 'email' ? send() : verify(); });
    if (el('gAgain')) el('gAgain').onclick = function () { send(true); };
    if (el('gBack')) el('gBack').onclick = function () { gate('email'); };
    if (el('gOut')) el('gOut').onclick = signOut;
    var first = el('gEmail') || el('gCode'); if (first) setTimeout(function () { first.focus(); }, 60);
  }
  function busy(on, text) { var b = el('gGo'); if (!b) return; b.disabled = on; if (on) { b.dataset.t = b.textContent; b.innerHTML = '<span class="tp-mk tp-sm tp-white"></span>'; } else b.textContent = text || b.dataset.t || 'OK'; }
  function fail(m) { var e = el('gErr'); if (e) { e.hidden = false; e.textContent = m; } }
  function send(again) {
    var v = again ? email : String((el('gEmail') || {}).value || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return fail('That doesn\'t look like an email address.');
    email = v; busy(true);
    sb.auth.signInWithOtp({ email: v, options: { shouldCreateUser: true, emailRedirectTo: location.origin + location.pathname } }).then(function (r) {
      if (r.error) { busy(false); return fail(/rate|seconds|too many/i.test(r.error.message) ? 'Too many tries. Wait a minute, then send a new code.' : 'The code didn\'t send: ' + r.error.message); }
      gate('code'); if (again && el('gErr')) { el('gErr').hidden = false; el('gErr').className = 'tp-okmsg'; el('gErr').textContent = 'New code sent.'; }
    });
  }
  function verify() {
    var code = String((el('gCode') || {}).value || '').replace(/\D/g, '');
    if (code.length < 6) return fail('Type the 6-digit code from the email.');
    busy(true);
    sb.auth.verifyOtp({ email: email, token: code, type: 'email' }).then(function (r) {
      if (r.error || !r.data || !r.data.session) { busy(false); return fail('That code didn\'t work or has expired. Send a new one.'); }
      enter();
    });
  }
  function enter() { gate(null); if (ready) ready(); }
  function signOut() {
    // This device stops getting the person's notifications when they sign out of it.
    var drop = PUSHDEV.supported() ? PUSHDEV.current().then(function (sub) { return sub ? sb.rpc('push_unsubscribe', { p_endpoint: sub.endpoint }).then(function () { return sub.unsubscribe(); }) : null; }).catch(function () {}) : Promise.resolve();
    Promise.race([drop, new Promise(function (r) { setTimeout(r, 2500); })]).then(function () { return sb.auth.signOut(); }).then(function () { try { sessionStorage.clear(); } catch (e) {} location.reload(); });
  }
  window.HUBAUTH = {
    onReady: function (fn) {
      ready = fn; gate('wait');
      sb.auth.getSession().then(function (r) {
        var s = r && r.data && r.data.session;
        if (s) { email = (s.user && s.user.email) || ''; if (/access_token=|error=/.test(location.hash)) { try { history.replaceState(null, '', location.pathname); } catch (e) {} } enter(); }
        else gate('email', /error_description=/.test(location.hash) ? 'That sign-in link has expired or was already used. Send a new one.' : '');
      }).catch(function () { gate('email'); });
    },
    signOut: signOut,
    email: function () { return email; },
  };
  window.HUBNEW = { version: CFG.version, _clashes: clashes, _limits: function (tx, P, afford) { return limitsData(tx, spendData(tx, new Date()), Object.assign({}, PLAN_DEFAULT, P || {}), new Date(), afford); },
    _forecast: function (o) { return forecastData(Object.assign({ P: Object.assign({}, PLAN_DEFAULT, o.P || {}), S: { recurring: [], through: '' }, tx: [], now: new Date(), link: null, entries: [], pay: [], inv: [], debts: [], visits: [], waiting: { drafts: 0, unbilled: 0 } }, o, { P: Object.assign({}, PLAN_DEFAULT, o.P || {}) })); } };
})();
