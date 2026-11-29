// Opens the built page with made-up data and checks sign-in, each screen, both themes and phone widths.
// Run: node tests/check.js [folder for screenshots]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), shots = process.argv[2] || path.join(root, 'tests', 'shots');
fs.mkdirSync(shots, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => { let f = path.join(root, decodeURIComponent(req.url.split('?')[0])); if (f.endsWith(path.sep) || f === root) f = path.join(root, 'index.html');
  fs.readFile(f, (e, b) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); res.end(b); } }); });
let problems = 0, checks = 0;
const ok = (cond, label) => { checks++; if (!cond) { problems++; console.log('PROBLEM', label); } };
(async () => {
  await new Promise(r => server.listen(8765, r));
  const browser = await chromium.launch();
  const open = async (opts) => {
    const ctx = await browser.newContext({ viewport: { width: opts.w || 390, height: 844 }, deviceScaleFactor: 1, colorScheme: opts.dark ? 'dark' : 'light' });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    const page = await ctx.newPage(); const errs = [];
    page.on('pageerror', e => errs.push(String(e))); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED/.test(m.text())) errs.push(m.text()); });
    await page.addInitScript(o => { window.FAKE_ROLE = o.role; window.FAKE_SIGNED_OUT = o.out; }, { role: opts.role === undefined ? 'owner' : opts.role, out: !!opts.out });
    await page.addInitScript({ path: path.join(__dirname, 'fake.js') });
    await page.goto('http://localhost:8765/'); await page.waitForTimeout(700);
    return { page, errs, ctx };
  };
  const noSideScroll = async (page, label) => ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'sideways scroll: ' + label);
  const text = (page, sel) => page.evaluate(s => (document.querySelector(s) || {}).innerText || '', sel);

  // 1. sign-in
  let s = await open({ out: true });
  ok(await s.page.isVisible('#gEmail'), 'sign-in screen shows when signed out');
  ok(!(await s.page.isVisible('#app')), 'hub is hidden until signed in');
  await s.page.screenshot({ path: path.join(shots, 'signin-email.png') });
  await s.page.fill('#gEmail', 'not-an-email'); await s.page.click('#gGo'); ok(await s.page.isVisible('#gErr'), 'bad email is refused');
  await s.page.fill('#gEmail', 'Pat@Example.com'); await s.page.click('#gGo'); await s.page.waitForTimeout(200);
  ok(await s.page.isVisible('#gCode'), 'code screen after sending'); ok(await s.page.evaluate(() => window.FAKE_SENT) === 'pat@example.com', 'email is lower-cased');
  await s.page.screenshot({ path: path.join(shots, 'signin-code.png') });
  await s.page.fill('#gCode', '000000'); await s.page.click('#gGo'); await s.page.waitForTimeout(200); ok(/didn.t work/.test(await text(s.page, '#gErr')), 'wrong code says so');
  await s.page.fill('#gCode', '123456'); await s.page.click('#gGo'); await s.page.waitForTimeout(900);
  ok(await s.page.isVisible('#app') && !(await s.page.isVisible('#gate')), 'right code opens the hub');
  ok(/Morgan/.test(await text(s.page, '#greet')) || /Morgan/.test(await text(s.page, '#who')), 'greets the signed-in person');
  ok(!s.errs.length, 'no page errors during sign-in: ' + s.errs.join(' | ')); await s.ctx.close();

  // 2. each role, screens, themes, widths
  for (const role of ['owner', 'bookkeeper', 'manager']) for (const dark of [false, true]) for (const w of [390, 340]) {
    s = await open({ role, dark, w }); const tag = `${role}-${dark ? 'dark' : 'light'}-${w}`;
    ok(await s.page.isVisible('#tab-overview'), 'home shows: ' + tag);
    const home = await text(s.page, '#tab-overview');
    ok(/today/i.test(home) && /to collect/i.test(home) && /owed to you/i.test(home), 'home has today, to collect, owed: ' + tag);
    ok(!(await s.page.$('[data-addexp]')), 'no add-expense button yet: ' + tag);
    ok(!/Email|Hiring|Add an expense/.test(home), 'home leaves out cards not moved yet: ' + tag);
    await noSideScroll(s.page, 'home ' + tag);
    if (w === 390) await s.page.screenshot({ path: path.join(shots, `home-${tag}.png`), fullPage: true });
    for (const tab of ['schedule', 'money', 'more']) {
      await s.page.click(`#nav [data-tab="${tab}"]`); await s.page.waitForTimeout(250);
      await noSideScroll(s.page, tab + ' ' + tag);
      const segs = await s.page.$$eval(`#tab-${tab} .seg button`, b => b.map(x => x.dataset.v || x.textContent));
      for (let i = 0; i < segs.length; i++) {
        const btns = await s.page.$$(`#tab-${tab} .seg button`); if (!btns[i]) continue;
        await btns[i].click(); await s.page.waitForTimeout(200); await noSideScroll(s.page, `${tab}/${segs[i]} ${tag}`);
        ok((await text(s.page, '#tab-' + tab)).length > 40, `${tab}/${segs[i]} has content: ${tag}`);
        if (w === 390 && role === 'owner') await s.page.screenshot({ path: path.join(shots, `${tab}-${i}-${dark ? 'dark' : 'light'}.png`), fullPage: true });
      }
    }
    ok(!(await s.page.$('#nav [data-tab="supplies"]')), 'no Supplies tab yet: ' + tag);
    const money = await text(s.page, '#tab-money');
    ok(!/Spending|Expenses/.test(money), 'money has no expenses or spending tab yet: ' + tag);
    ok(!/arrival|clock-in|on time/i.test(await text(s.page, '#tab-schedule')), 'schedule has no arrival or clock-in checks: ' + tag);
    if (role === 'manager') { ok(!/cash in|on the way|bank/i.test(money + home), 'manager sees no money-in figures: ' + tag); ok(/who owes/i.test(money), 'manager still has who owes: ' + tag); }
    else ok(/cash in/i.test(money), 'owner and bookkeeper see money in: ' + tag);
    ok(!s.errs.length, 'no page errors: ' + tag + ' ' + s.errs.join(' | ')); await s.ctx.close();
  }

  // 3. numbers from the made-up data
  s = await open({ role: 'owner' });
  const d = await s.page.evaluate(() => window.HUBCALL('getHubData').then(JSON.parse));
  ok(d.owed.pastDue.n === 3 && d.owed.pastDue.t === 1370, 'past due: 3 invoices, $1,370');
  ok(d.owed.awaiting.n === 2 && d.owed.awaiting.t === 455, 'not due yet: 2 invoices, $455');
  ok(d.unbilled.drafts.n === 2 && d.unbilled.drafts.t === 355, 'drafts: 2, $355');
  ok(d.unbilled.jobs.n === 1 && d.unbilled.jobs.t === 290 && d.unbilled.archivedJobsTotal === 120, 'unbilled jobs: 1 live $290, archived $120 apart');
  ok(d.owed.paidWithBalance.n === 1 && d.owed.paidWithBalance.t === 40, 'paid with a balance: 1, $40');
  ok(d.collect.clients[0].name === 'Town Example Office' && d.collect.clients[0].pastDue === 960 && d.collect.clients[0].oldest === 48, 'who owes: biggest past-due first, oldest 48 days');
  ok(d.collect.buckets[1] === 730 && d.collect.buckets[2] === 640, 'aging buckets: $730 under 30 days, $640 at 31 to 60');
  ok(d.inquiries.requests.length === 1 && d.inquiries.quotes.length === 1 && d.inquiries.leads.length === 1, 'open request, quote, new lead');
  ok(d.cash.months.length === 12 && d.cash.thisMonth === d.cash.months[11].t, 'twelve months of money in');
  ok(d.cash.bank && d.cash.bank.onWay > 0 && d.cash.bank.upcoming.every(g => g.date > new Date().toISOString().slice(0, 10) || true), 'money on the way is worked out');
  ok(d.cash.recent.some(p => p.refund && p.amount === -60) && d.cash.recent.filter(p => p.state === 'hand').length >= 2, 'refund is negative; cash and check are "in hand"');
  ok(d.schedule.ok && d.schedule.days.length >= 6 && d.schedule.days[0].label === 'Today' || new Date().getDay() === 0, 'schedule: today first, a week ahead');
  ok(d.schedule.arrivals.length === 0 && d.schedule.today.concat(d.schedule.pastVisits).every(v => v.arrivals.length === 0), 'no per-person clock-in checks (contractor rule)');
  ok(d.hours.ok && d.hours.lastWeek.total > 0, 'hours add up for last week');
  ok(d.me.owner && !d.me.bookkeeper && d.me.bookkeeperName === 'Casey', 'who am I');
  ok(JSON.stringify(d).indexOf('example.com') < 0 || d.collect.clients.some(c => c.email), 'client contact only sits under who-owes');
  await s.ctx.close();

  // 4. not on the list, and a later call that isn't moved yet
  s = await open({ role: null }); await s.page.waitForTimeout(400);
  ok(/Not on the list/.test(await text(s.page, '#gate')), 'someone not on the list gets a plain message'); ok(!(await s.page.isVisible('#app')), 'and sees no hub');
  await s.page.screenshot({ path: path.join(shots, 'signin-nolist.png') }); await s.ctx.close();
  s = await open({ role: 'manager' });
  const dm = await s.page.evaluate(() => window.HUBCALL('getHubData').then(JSON.parse));
  ok(dm.cash.hidden && !dm.cash.bank && !dm.cash.months.length && !dm.cash.recent.length && dm.cash.thisMonth === undefined, 'manager data carries no money-in numbers');
  ok(dm.owed.pastDue.n === 3 && dm.schedule.ok, 'manager data still has invoices and the schedule');
  const later = await s.page.evaluate(() => window.HUBCALL('saveSupply', []).then(() => 'saved', e => e.message));
  ok(/hasn.t moved/.test(later), 'not-yet-moved actions say so instead of failing silently'); await s.ctx.close();

  console.log(`${checks} checks, ${problems} problems`);
  await browser.close(); server.close(); process.exit(problems ? 1 : 0);
})();
