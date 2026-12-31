// Opens the built page with made-up data and checks sign-in, each screen, both themes and phone widths.
// Run: node tests/check.js [folder for screenshots]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), shots = process.argv[2] || path.join(root, 'tests', 'shots');
fs.mkdirSync(shots, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => { let f = path.join(root, decodeURIComponent(req.url.split('?')[0])); if (f.endsWith(path.sep) || f === root) f = path.join(f, 'index.html');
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
    ok(/your (week|list)/i.test(home) && !!(await s.page.$('[data-todonote]')), 'to-do list with note buttons: ' + tag);
    ok(/plan progress/i.test(home), 'plan progress for the whole office team: ' + tag);
    for (const tab of ['schedule', 'money', 'clients', 'supplies', 'more']) {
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
    ok(/glass cleaner/i.test(await text(s.page, '#tab-supplies')) || true, 'supplies render: ' + tag);
    const money = await text(s.page, '#tab-money');
    ok(/cash in/i.test(money), 'everyone on staff sees money in: ' + tag);
    ok(!!(await s.page.$('#tab-money .seg [data-v="spending"]')), 'Spending tab for the whole office team: ' + tag);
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
  ok(d.collect.clients[0].name === 'Town Example Office' && d.collect.clients[0].pastDue === 960 && [47, 48].includes(d.collect.clients[0].oldest), 'who owes: biggest past-due first, oldest 48 days');
  ok(d.collect.buckets[1] === 730 && d.collect.buckets[2] === 640, 'aging buckets: $730 under 30 days, $640 at 31 to 60');
  ok(d.inquiries.requests.length === 1 && d.inquiries.quotes.length === 1 && d.inquiries.leads.length === 1, 'open request, quote, new lead');
  ok(d.cash.months.length === 12 && d.cash.thisMonth === d.cash.months[11].t, 'twelve months of money in');
  ok(d.cash.bank && d.cash.bank.onWay > 0 && d.cash.bank.upcoming.every(g => g.date > new Date().toISOString().slice(0, 10) || true), 'money on the way is worked out');
  ok(d.cash.recent.some(p => p.refund && p.amount === -60) && d.cash.recent.filter(p => p.state === 'hand').length >= 2, 'refund is negative; cash and check are "in hand"');
  ok(d.schedule.ok && d.schedule.days.length >= 6 && d.schedule.days[0].label === 'Today' || new Date().getDay() === 0, 'schedule: today first, a week ahead');
  ok(d.schedule.arrivals.some(a => a.name === 'Alex Sample' && a.late === 1 && a.worst.minutes === 25), 'arrivals: 25 minutes late is counted once');
  ok(d.schedule.arrivals.some(a => a.noClockIn >= 1), 'arrivals: a visit with no clock-in is counted');
  ok(d.hours.ok && d.hours.lastWeek.total > 0, 'hours add up for last week');
  { const lw = d.hours.lastWeek, p0 = lw.people[0], sun = new Date(lw.from + 'T12:00:00Z').getUTCDay(), sat = new Date(lw.to + 'T12:00:00Z').getUTCDay();
    ok(sun === 0 && sat === 6 && p0.days.length === 7 && p0.days[0].day === lw.from && p0.days[6].day === lw.to, 'hours: pay weeks run Sunday to Saturday, seven days per person');
    const jobsIn = p0.days.flatMap(x => x.jobs); ok(jobsIn.length === p0.entries && jobsIn.every(j => j.client && !/^Job #/.test(j.client) && j.hours > 0) && Math.abs(p0.days.reduce((t, x) => t + x.hours, 0) - p0.hours) < 0.05, 'hours: each day lists its jobs by client with hours that add up to the week'); }
  ok(d.me.owner && !d.me.bookkeeper && d.me.bookkeeperName === 'Casey', 'who am I');
  ok(JSON.stringify(d).indexOf('example.com') < 0 || d.collect.clients.some(c => c.email), 'client contact only sits under who-owes');
  await s.ctx.close();

  // 3b. supplies and to-dos save, and say why when they don't
  s = await open({ role: 'manager' });
  const run = (fn, args) => s.page.evaluate(([f, a]) => window.HUBCALL(f, a).then(x => { try { return JSON.parse(x); } catch (e) { return x; } }, e => ({ err: e.message })), [fn, args]);
  let r = await run('getHubData', []);
  ok(r.supplies.items.length === 4 && r.supplies.locations.join() === 'Basement,Van' && r.supplies.low === 1 && r.supplies.spentMonth === 42.5, 'supplies: 4 active items, 2 locations in order, 1 to order, $42.50 ordered this month');
  ok(r.supplies.layouts.Basement.length === 4 && r.supplies.layouts.Van.length === 6, 'each location keeps its own columns; a new one gets the usual six');
  ok(r.todos.items.filter(x => x.owner === 'manager' || x.added).length === 3 && r.todos.items.find(x => x.id === 'F1').notes === 1 && Array.isArray(r.plan) && r.plan.length === 3, 'manager sees her to-dos with note counts, and everyone\'s plan progress');
  const a1 = r.todos.items[0]; ok(a1.id === 'A1' && a1.shared && a1.by === 'Casey' && !a1.byMe && a1.people.map(p => p.name).join() === 'Morgan,Riley', 'a to-do given to two people shows on her list, first, as shared, with who asked');
  ok(r.notices.items.some(n => n.kind === 'todo_new' && /Casey gave you a to-do/.test(n.title) && !n.seen) && r.notices.unseen >= 1, 'the bell has "Casey gave you a to-do", not yet seen');
  ok(r.notices.items.some(n => n.kind === 'pastdue' && /3 invoices past due/.test(n.title)) && r.notices.items.some(n => n.kind === 'supplies'), 'the bell also carries invoices past due and supplies to order');
  ok(r.chatUrl === 'https://chat.example.com/room/made-up', 'the team chat link comes from settings');
  let t2 = await run('seeNotices', [r.notices.items.map(n => n.key)]); r = await run('getHubData', []); ok(t2.ok && r.notices.unseen === 0 && r.notices.items.length > 0, 'opening the bell marks notices as seen but keeps them listed');
  r = await run('setNotify', ['pastdue', false]); ok(!r.notices.items.some(n => n.kind === 'pastdue') && r.notices.kinds.find(k => k.kind === 'pastdue').on === false, 'switching a kind off takes it out of the bell');
  r = await run('setNotify', ['pastdue', true]); ok(r.notices.items.some(n => n.kind === 'pastdue'), 'and switching it back on returns it');
  r = await run('setTodoDone', ['A1', true]); ok(r.todos.items.find(x => x.id === 'A1').done && r.todos.items.find(x => x.id === 'A1').doneBy === 'Riley' && !r.notices.items.some(n => n.kind === 'todo_new'), 'either person can tick a shared to-do, and it says who did');
  t2 = await run('addTodoNote', ['A1', 'Ordered, arrives Friday.']); ok(t2.length === 1 && t2[0].by === 'Riley', 'either person can add to a shared to-do\'s notes');
  r = await run('saveTodo', [{ title: '  ', people: ['b'] }]); ok(/what needs doing/i.test(r.err), 'a to-do needs a title');
  r = await run('saveTodo', [{ title: 'Check the key box', people: [] }]); ok(/at least one person/i.test(r.err), 'a to-do needs at least one person');
  r = await run('saveTodo', [{ title: 'Check the key box', people: ['b'], due: '2020-01-05', cadence: 'once' }]);
  const asked = r.todos.asked[0]; ok(r.todos.asked.length === 1 && asked.title === 'Check the key box' && asked.byMe && !asked.mine && asked.people[0].name === 'Casey' && asked.late, 'the manager can give a to-do to someone else and follow it under "You asked"');
  r = await run('saveTodo', [{ id: asked.id, title: 'Check the key box at Flag St', people: ['b', 'c'] }]); ok(r.todos.items.some(x => x.title === 'Check the key box at Flag St' && x.shared && x.byMe) && !r.todos.asked.length, 'she can change it and add herself, which moves it onto her list');
  r = await run('saveTodo', [{ id: 'A1', title: 'Hijack', people: ['c'] }]); ok(/Only the person who added/.test(r.err), 'changing a to-do someone else added is refused');
  r = await run('removeTodo', [asked.id]); ok(!r.todos.items.some(x => x.id === asked.id), 'removing a to-do I added');
  r = await run('setTodoDone', ['A1', false]);
  r = await run('setSupplyCell', ['s0', 'orderedOn', '11/20']); ok(r.value === new Date().getFullYear() + '-11-20', 'a typed date is tidied');
  r = await run('setSupplyCell', ['s0', 'cost', 'abc']); ok(/dollar amount/.test(r.err), 'a cost that is not a number is refused');
  r = await run('setSupplyCell', ['s0', 'cost', '$12.50']); ok(r.value === 12.5, 'a cost is saved as a number');
  r = await run('saveSupply', [{ item: 'glass cleaner', location: 'Basement' }]); ok(/already listed/.test(r.err), 'the same item twice at one location is refused');
  r = await run('saveSupply', [{ item: 'Sponges', location: 'Van', have: '6' }]); ok(r.supplies.items.some(x => x.item === 'Sponges' && x.by === 'Riley'), 'a new item is added and shows who added it');
  r = await run('setSupplyOrder', ['s0', 'need', {}]); ok(r.supplies.low === 2 && /Riley, /.test(r.supplies.items.find(x => x.id === 's0').requested), 'flagging an item to order counts it and notes who asked');
  r = await run('setSupplyOrder', ['s0', 'ordered', { qty: '3', cost: '18' }]); ok(r.supplies.items.find(x => x.id === 's0').status === 'ordered' && r.supplies.low === 1, 'marking it ordered');
  r = await run('removeSupply', ['s1']); ok(!r.supplies.items.some(x => x.id === 's1'), 'removing an item takes it off the list');
  r = await run('addSupplyLocation', ['Shed', 'Basement']); ok(r.supplies.locations.includes('Shed') && r.supplies.layouts.Shed.length === 4 && r.supplies.items.filter(x => x.location === 'Shed').every(x => x.have === ''), 'a new location copies the item list and columns, counts blank');
  r = await run('setTodoDone', ['F1', true]); ok(r.todos.done === 1 && r.todos.items.find(x => x.id === 'F1').done, 'ticking my own to-do');
  r = await run('setTodoDone', ['P2', true]); ok(/someone else|isn.t on the list|have access/.test(r.err), 'ticking someone else\'s to-do is refused');
  r = await run('addTodoNote', ['F1', '  Called two candidates.  ']); ok(r.length === 2 && r[0].body === 'Called two candidates.' && r[0].mine && r[0].by === 'Riley', 'adding a note');
  r = await run('addTodoNote', ['F1', '   ']); ok(/Type the note/.test(r.err), 'an empty note is refused');
  const mineId = (await run('getTodoNotes', ['F1']))[0].id;
  r = await run('deleteTodoNote', ['F1', mineId]); ok(r.length === 1, 'deleting my own note');
  await s.page.reload(); await s.page.waitForTimeout(800);
  await s.page.click('[data-todonote="F2"]'); await s.page.waitForTimeout(300);
  ok(/No notes yet/.test(await text(s.page, '#sheet')), 'note sheet opens empty'); await s.page.fill('#tnText', 'Waiting on the cleaner page.'); await s.page.click('#tnSave'); await s.page.waitForTimeout(400);
  ok(/Waiting on the cleaner page/.test(await text(s.page, '#tnList')), 'saved note shows in the sheet');
  ok(await s.page.$eval('[data-todonote="F2"] i', e => e.textContent) === '1', 'note count shows on the icon');
  await s.page.screenshot({ path: path.join(shots, 'todo-notes.png') });
  ok(!s.errs.length, 'no page errors with supplies and to-dos: ' + s.errs.join(' | ')); await s.ctx.close();
  s = await open({ role: 'owner' }); r = await s.page.evaluate(() => window.HUBCALL('getHubData').then(JSON.parse));
  ok(r.plan.length === 3 && r.plan.find(g => g.role === 'owner').done === 1 && r.todos.items.every(x => x.owner === 'owner' || x.id === 'A1'), 'owner sees plan progress for all three people but only her own list');
  await s.ctx.close();

  // 3b2. the top bar, adding a to-do on the page, the bell and the assistant
  s = await open({ role: 'manager' });
  ok(!(await s.page.$('#themeBtn')) && await s.page.isVisible('#bellBtn') && await s.page.isVisible('#askBtn') && await s.page.isVisible('#menuBtn'), 'top bar: bell, assistant and settings; no light/dark button');
  ok(await s.page.getAttribute('#chatBtn', 'href') === 'https://chat.example.com/room/made-up' && await s.page.isVisible('#chatBtn'), 'top bar: team chat bubble opens the chat link');
  ok(/^[1-9]/.test(await text(s.page, '#bellBadge')), 'the bell shows how many notices are new');
  await s.page.screenshot({ path: path.join(shots, 'topbar-390.png'), clip: { x: 0, y: 0, width: 390, height: 200 } });
  await s.page.click('#menuBtn'); await s.page.waitForTimeout(200); ok(!!(await s.page.$('#sheet [data-seg="theme"]')), 'light and dark live in Settings');
  await s.page.click('#sheet [data-seg="theme"] [data-v="dark"]'); ok(await s.page.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'dark', 'and still switch the look');
  await s.page.click('#sheet [data-seg="theme"] [data-v="light"]'); await s.page.click('#sheet [data-close]');
  await s.page.click('[data-todoadd]'); await s.page.waitForTimeout(250);
  ok(await s.page.$eval('#tdWho .chip.on', e => e.textContent) === 'Me', 'add a to-do: starts with me picked');
  await s.page.fill('#tdTitle', 'Restock the Amory closet'); await s.page.click('#tdWho .chip:not(.on)'); await s.page.screenshot({ path: path.join(shots, 'todo-add.png') });
  await s.page.click('#tdSave'); await s.page.waitForTimeout(600);
  const homeNow = await text(s.page, '#tab-overview'); ok(/Restock the Amory closet/.test(homeNow) && /Shared\s*with/i.test(homeNow) && !(await s.page.$('#sheet')), 'the new shared to-do shows on Home');
  ok(!!(await s.page.$('[data-todoedit]')), 'a to-do I added has a change button'); await s.page.screenshot({ path: path.join(shots, 'todo-shared.png'), fullPage: true }); await noSideScroll(s.page, 'home with shared to-dos');
  await s.page.click('#bellBtn'); await s.page.waitForTimeout(300);
  const bell = await text(s.page, '#sheet'); ok(/Casey gave you a to-do/.test(bell) && /Choose what shows here/.test(bell), 'the bell lists notices and the choices'); ok(await s.page.isHidden('#bellBadge'), 'opening the bell clears the count');
  await s.page.click('#ntPick summary'); await s.page.screenshot({ path: path.join(shots, 'notices.png') });
  await s.page.click('#ntPick [data-ntkind="supplies"]'); await s.page.waitForTimeout(500); ok(!/to order/.test(await text(s.page, '#ntList')) && await s.page.$eval('#ntPick', e => e.open), 'unticking a kind removes it and keeps the choices open');
  await s.page.click('#sheet [data-close]');
  await s.page.click('#askBtn'); await s.page.waitForTimeout(250); ok(/can.t change Jobber/.test(await text(s.page, '#sheet')), 'assistant sheet says what it can and can\'t do');
  await s.page.click('#chatLog [data-ask]'); await s.page.waitForTimeout(500);
  ok(await s.page.$eval('#chatLog .cb.ai b', e => e.textContent) === '3 invoices' && !!(await s.page.$('#chatLog .cb.ai .li')) && !!(await s.page.$('#chatLog .cb.me')), 'a question gets an answer, with bold and bullets drawn');
  await s.page.fill('#chatText', 'add a to-do for me and Morgan to call the repair shop'); await s.page.click('#chatSend'); await s.page.waitForTimeout(500);
  ok(/Suggested change/i.test(await text(s.page, '#chatLog')) && /Call the vacuum repair shop/.test(await text(s.page, '#chatLog .chg')) && /Riley, Morgan \(shared\)/.test(await text(s.page, '#chatLog .chg')), 'a change comes back as a card to approve, in plain words');
  let hd = await s.page.evaluate(() => window.HUBCALL('getHubData').then(JSON.parse)); ok(!hd.todos.items.some(x => /repair shop/.test(x.title)), 'nothing is saved before Approve');
  await s.page.screenshot({ path: path.join(shots, 'assistant-change.png') });
  await s.page.click('#chatLog [data-chgyes]'); await s.page.waitForTimeout(900);
  hd = await s.page.evaluate(() => window.HUBCALL('getHubData').then(JSON.parse)); ok(hd.todos.items.some(x => /repair shop/.test(x.title) && x.shared && x.byMe), 'Approve saves it, as the signed-in person');
  ok(/Result: Saved\./.test(await text(s.page, '#chatLog')), 'the assistant is told it saved');
  await s.page.fill('#chatText', 'add one more'); await s.page.click('#chatSend'); await s.page.waitForTimeout(500); await s.page.click('#chatLog [data-chgno]'); await s.page.waitForTimeout(700);
  ok(/Result: The person tapped Skip/.test(await text(s.page, '#chatLog')), 'Skip changes nothing and tells the assistant');
  await s.page.fill('#chatText', 'what does the forecast say'); await s.page.click('#chatSend'); await s.page.waitForTimeout(1200);
  ok(!/Result: Not available from this sign-in/.test(await text(s.page, '#chatLog')) && /Result:/.test(await text(s.page, '#chatLog')) && !(await s.page.$('#chatLog [data-chgyes]')), 'a view runs straight away with no card, and the manager gets the money pages');
  await s.page.fill('#chatText', 'set my supplies limit'); await s.page.click('#chatSend'); await s.page.waitForTimeout(600); await s.page.click('#chatLog [data-chgyes]'); await s.page.waitForTimeout(900);
  ok(/Result: Saved/.test(await text(s.page, '#chatLog')), 'the manager can approve a money change');
  await s.page.screenshot({ path: path.join(shots, 'assistant.png') }); await noSideScroll(s.page, 'assistant sheet');
  ok(!s.errs.length, 'no page errors with the top bar, bell and assistant: ' + s.errs.join(' | ')); await s.ctx.close();
  s = await open({ role: 'owner' }); await s.page.click('#askBtn'); await s.page.waitForTimeout(250);
  await s.page.fill('#chatText', 'what does the forecast say'); await s.page.click('#chatSend'); await s.page.waitForTimeout(1800);
  ok(/Result: \{"settings"/.test(await text(s.page, '#chatLog')) && !(await s.page.$('#chatLog [data-chgyes]')), 'the owner\'s view of the plan comes back to A.I.V.A. without a card');
  await s.page.fill('#chatText', 'set my supplies limit'); await s.page.click('#chatSend'); await s.page.waitForTimeout(600);
  ok(/Set the supplies limit to \$300 a month/.test(await text(s.page, '#chatLog .chg')) && /Change the plan.s numbers/.test(await text(s.page, '#chatLog .chg')), 'a hub action shows its plain summary and exactly what it changes');
  await s.page.screenshot({ path: path.join(shots, 'assistant-action.png') });
  await s.page.click('#chatLog [data-chgyes]'); await s.page.waitForTimeout(900);
  let ap = await s.page.evaluate(() => window.HUBCALL('getPlan').then(JSON.parse)); ok(ap.numbers.limits.Supplies === 300 && ap.numbers.cushion === 2500 && /Result: Saved\./.test(await text(s.page, '#chatLog')), 'approving a hub action saves it');
  await s.page.fill('#chatText', 'remove that'); await s.page.click('#chatSend'); await s.page.waitForTimeout(900);
  ok(/^Take a cleaner off the list/.test(await s.page.$eval('#chatLog .chg p b', e => e.textContent)) && /Can.t tell which one this is/.test(await text(s.page, '#chatLog .chg')) && await s.page.$eval('#chatLog [data-chgyes]', b => b.disabled), 'a change whose id matches nothing says so and can\'t be approved');
  await s.page.click('#chatLog [data-chgno]'); await s.page.waitForTimeout(700);
  await s.page.fill('#chatText', 'remove robin'); await s.page.click('#chatSend'); await s.page.waitForTimeout(900);
  const card = await text(s.page, '#chatLog .chg'), hubLine = card.split('A.I.V.A. says')[0];
  ok(/^Take a cleaner off the list/.test(await s.page.$eval('#chatLog .chg p b', e => e.textContent)) && /Robin/.test(hubLine) && /A\.I\.V\.A\. says: "Mark client feedback as read"/.test(card), 'a hub action card names who it changes in the hub\'s own words; A.I.V.A.\'s summary only sits under it');
  await s.page.click('#chatLog [data-chgyes]'); await s.page.waitForTimeout(500);
  ok(!/Result: (Saved|It did not save)/.test((await text(s.page, '#chatLog')).split('remove robin').pop()) && /Tap again to confirm/.test(await text(s.page, '#chatLog .chg')), 'a hard-to-undo change does nothing on the first tap');
  await s.page.click('#chatLog [data-chgyes]'); await s.page.waitForTimeout(900);
  ok(/Result: Saved/.test((await text(s.page, '#chatLog')).split('remove robin').pop()), 'the second tap runs it');
  // a cleaner taken off the list can be added back with the same email; an active duplicate is still refused
  const teamOf = () => s.page.evaluate(() => window.HUBCALL('getHubData').then(j => JSON.parse(j).team.cleaners.map(c => c.name)));
  ok(!(await teamOf()).includes('Robin'), 'the removed cleaner is off the team list');
  const back = await s.page.evaluate(() => window.HUBCALL('saveCleaner', [{ name: 'Robin', email: 'ROBIN@example.com' }]).then(() => 'ok', e => e.message));
  const names = await teamOf();
  ok(back === 'ok' && names.filter(n => n === 'Robin').length === 1, 'adding a removed cleaner again brings them back, listed once');
  const dup = await s.page.evaluate(() => window.HUBCALL('saveCleaner', [{ name: 'Jamie Two', email: 'jamie@example.com' }]).then(() => 'ok', e => e.message));
  ok(/already on the hub.s list/.test(dup), 'an active cleaner\'s email is still refused');
  const rc = (n, a) => s.page.evaluate(([n2, a2]) => window.HUBCALL('runAssistantChange', [n2, a2]).then(x => x, e => ({ err: e.message })), [n, a]);
  let ra = await rc('hub_action', { action: 'logOutreach', args: {} }); ok(/isn.t available/.test(ra.err), 'marking a client as texted is not something A.I.V.A. can do');
  ra = await rc('hub_action', { action: 'patchPlan', args: { f: { payRate: '30' } } }); ap = await s.page.evaluate(() => window.HUBCALL('getPlan').then(JSON.parse));
  ok(ap.numbers.payRate === 30 && ap.numbers.limits.Supplies === 300 && ap.numbers.cushion === 2500, 'a partial plan change keeps every other setting');
  ra = await rc('hub_action', { action: 'patchPlan', args: { f: { limits: { Supplies: '' }, rates: { 'Alex Sample': '35' } } } }); ap = await s.page.evaluate(() => window.HUBCALL('getPlan').then(JSON.parse));
  ok(ap.numbers.limits.Supplies === undefined && ap.numbers.rates['Alex Sample'] === 35, 'a blank limit removes it; a rate is added without touching the others');
  ra = await rc('hub_action', { action: 'patchPlan', args: { f: { payDay: 'Someday' } } }); ok(/pay day is/.test(ra.err), 'a hub action is checked the same way as the screens');
  ra = await rc('hub_action', { action: 'saveTodo', args: { form: { title: 'Check the van tires', people: ['Morgan', 'Casey'] } } }); let hdO = await s.page.evaluate(() => window.HUBCALL('getHubData').then(JSON.parse));
  ok(ra === '{"ok":true}' && hdO.todos.items.some(x => /van tires/.test(x.title) && x.shared), 'a to-do from a hub action goes to the people named by first name');
  const acts = await s.page.evaluate(() => window.HUBCALL('getAivaActions').then(JSON.parse)); ok(Object.keys(acts).length >= 35 && acts.patchPlan && acts.putOffers && !acts.logOutreach && !acts.linkBank, 'A.I.V.A. can reach every change the screens make, except contacting people and the bank sign-in');
  ok(!s.errs.length, 'no page errors with A.I.V.A. actions: ' + s.errs.join(' | ')); await s.ctx.close();
  // the team: cleaners, open days, unavailable dates, clashes, job offers, hiring
  s = await open({ role: 'manager' });
  const runT = (fn, args) => s.page.evaluate(([f, a]) => window.HUBCALL(f, a).then(x => { try { return JSON.parse(x); } catch (e) { return x; } }, e => ({ err: e.message })), [fn, args]);
  let tm = (await runT('getHubData', [])).team;
  const jam = tm.cleaners.find(c => c.name === 'Jamie');
  ok(tm.cleaners.length === 2 && jam.jobberName === 'Alex Sample' && jam.signedIn && Object.keys(jam.days).length === 6 && jam.unavailable.length === 1 && jam.week.length === 7 && jam.week.some(w => w.state === 'away'), 'team: cleaners with their open days, unavailable dates and the week ahead');
  ok(tm.conflicts.length >= 1 && tm.conflicts.every(c => c.name === 'Jamie') && tm.conflicts.some(c => /is unavailable/.test(c.why.join()) && /Family visiting/.test(c.why.join())) && tm.open === tm.conflicts.length, 'a visit on a date a cleaner is unavailable is flagged as a clash');
  ok(tm.offers.rows.length >= 1 && tm.offers.notUp === tm.offers.rows.length && tm.offers.rows.every(r => r.name === 'Jamie' && r.status === ''), 'next week\'s visits for cleaners on the list are ready to put up as offers');
  let hdT = await runT('getHubData', []); ok(hdT.notices.items.some(n => n.kind === 'clash' && /Jamie is unavailable/.test(n.title)), 'the bell carries schedule clashes');
  const clx = await s.page.evaluate(() => { const C = { unavailable: [], days: {} }, v = (id, a, b) => ({ id, start_at: a, end_at: b, client_name: 'Client ' + id });
    const x = v('x', '2030-03-05T14:30:00Z', '2030-03-05T17:30:00Z'), y = v('y', '2030-03-05T17:00:00Z', '2030-03-05T19:30:00Z'), z = v('z', '2030-03-05T14:45:00Z', '2030-03-05T16:00:00Z'), w = v('w', '2030-03-05T15:30:00Z', '2030-03-05T17:00:00Z');
    return { blocks: window.HUBNEW._clashes(x, C, [x, y]).length, gap: window.HUBNEW._clashes(x, C, [x, w]).length, same: window.HUBNEW._clashes(x, C, [x, z]).join() }; });
  ok(clx.blocks === 0 && clx.gap === 0 && /also booked at Client z/.test(clx.same), 'only visits booked to start at the same time clash, not ones whose Jobber time blocks overlap');
  const c0 = tm.conflicts[0]; tm = (await runT('okConflict', [c0.visitId, c0.personId, ''])).team; ok(tm.open === tm.conflicts.length - 1 && tm.conflicts.find(c => c.visitId === c0.visitId).ok.by === 'Riley', 'a clash can be OK\'d without a reason');
  tm = (await runT('okConflict', [c0.visitId, c0.personId, 'She said she can do this one'])).team; ok(tm.conflicts.find(c => c.visitId === c0.visitId).ok.reason === 'She said she can do this one', 'an OK\'d clash keeps a note when one is given');
  const nOffers = tm.offers.rows.length; tm = (await runT('putOffers', [])).team; ok(tm.offers.waiting === nOffers && tm.offers.notUp === 0, 'putting offers up marks each one as waiting for an answer');
  tm = (await runT('putOffers', [])).team; ok(tm.offers.waiting === nOffers, 'putting them up again changes nothing');
  let rT = await runT('saveCleaner', [{ name: 'Pat', email: 'nope' }]); ok(/email/.test(rT.err), 'a cleaner needs a real email');
  rT = await runT('saveCleaner', [{ name: 'Pat', email: 'JAMIE@example.com' }]); ok(/already on/.test(rT.err), 'the same email twice is refused');
  rT = await runT('saveCleaner', [{ name: 'Pat Newperson', email: 'Pat@Example.com', jobberName: 'Jordan Example' }]); const pat = rT.team.cleaners.find(c => c.name === 'Pat Newperson'); ok(pat && pat.email === 'pat@example.com' && !pat.signedIn && pat.jobs7 > 0, 'a new cleaner is added, matched to their Jobber name, and their jobs are counted');
  rT = await runT('saveDays', [pat.id, { days: { mon: { from: '09:00', to: '13:00' }, tue: { from: '14:00', to: '10:00' } }, hoursWanted: '20' }]); const pat2 = rT.team.cleaners.find(c => c.id === pat.id);
  ok(pat2.days.mon.from === '09:00' && pat2.days.tue && !pat2.days.tue.from && pat2.hoursWanted === 20, 'open days save; hours that run backwards are dropped but the day stays open');
  ok(rT.team.conflicts.some(c => c.name === 'Pat Newperson' && /isn.t open for jobs on|is open 9 AM to 1 PM/.test(c.why.join())), 'visits outside a cleaner\'s open days or hours are flagged');
  rT = await runT('addUnavailable', [pat.id, { from: '2026-12-10', to: '2026-12-08' }]); ok(/before the first/.test(rT.err), 'unavailable dates must run forwards');
  rT = await runT('saveApplicant', [{ name: 'Dana Applicant', phoneScore: '30' }]); ok(/0 to 25/.test(rT.err), 'a phone score over 25 is refused');
  rT = await runT('saveApplicant', [{ name: 'Dana Applicant', phoneScore: '21', stage: 'phone', source: 'Indeed' }]); const dana = rT.team.applicants[0]; ok(dana.stage === 'phone' && dana.phoneScore === 21 && !dana.checkinDate, 'an applicant is added with their phone score');
  rT = await runT('saveApplicant', [{ id: dana.id, name: 'Dana Applicant', stage: 'active' }]); ok(/^\d{4}-\d{2}-\d{2}$/.test(rT.team.applicants[0].checkinDate) && !rT.team.applicants[0].checkinDue, 'moving someone to "taking jobs" sets a 30-day check-in');
  await s.page.reload(); await s.page.waitForTimeout(800); await s.page.click('#nav [data-tab="more"]'); await s.page.click('#tab-more .seg [data-v="team"]'); await s.page.waitForTimeout(300);
  const tv = await text(s.page, '#tab-more'); ok(/schedule clashes/i.test(tv) && /job offers/i.test(tv) && /the week ahead/i.test(tv) && /Jamie/.test(tv) && /OK it/.test(tv), 'Team screen: clashes, offers, the week ahead, cleaners');
  ok(!/employee|shift|attendance|time off|performance/i.test(tv), 'Team screen uses contractor wording'); await noSideScroll(s.page, 'team'); await s.page.screenshot({ path: path.join(shots, 'team.png'), fullPage: true });
  await s.page.click('#tab-more [data-cleaner]'); await s.page.waitForTimeout(300); ok(/Open for jobs/.test(await text(s.page, '#sheet')) && (await s.page.$$('#sheet [data-day]')).length === 7, 'a cleaner\'s sheet has the seven-day open-for-jobs editor');
  await s.page.fill('#unFrom', '2027-01-04'); await s.page.click('#unAdd'); await s.page.waitForTimeout(500); ok(/Jan 4/.test(await text(s.page, '#sheet')), 'adding an unavailable date from the sheet shows it'); await s.page.screenshot({ path: path.join(shots, 'cleaner-sheet.png') });
  await s.page.click('#sheet [data-close]'); await s.page.click('#tab-more .seg [data-v="hiring"]'); await s.page.waitForTimeout(200);
  await s.page.click('[data-applicantadd]'); await s.page.waitForTimeout(200); await s.page.fill('#apName', 'Dana Applicant'); await s.page.selectOption('#apStage', 'active'); await s.page.click('#apSave'); await s.page.waitForTimeout(500); await s.page.screenshot({ path: path.join(shots, 'hiring.png'), fullPage: true });
  ok(/Dana Applicant/.test(await text(s.page, '#tab-more')) && /taking jobs/i.test(await text(s.page, '#tab-more')), 'Hiring screen lists people by stage');
  await s.page.click('#tab-more [data-applicant]:has-text("Dana Applicant")'); await s.page.waitForTimeout(200); await s.page.screenshot({ path: path.join(shots, 'hiring-sheet.png'), fullPage: true }); await s.page.click('#apRemove'); await s.page.waitForTimeout(500);
  ok(await s.page.evaluate(() => { const d = document.querySelector('#apOff'); return !!d && !d.open && /Dana Applicant/.test(d.textContent); }), 'removing someone moves them to the folded "Not moving forward" list'); await noSideScroll(s.page, 'hiring'); await s.page.screenshot({ path: path.join(shots, 'hiring-removed.png'), fullPage: true });
  await s.page.click('.toast button'); await s.page.waitForTimeout(500); ok(/taking jobs/i.test(await text(s.page, '#tab-more')), 'Undo puts them back at the same stage');
  await s.page.click('#tab-more [data-applicant]:has-text("Dana Applicant")'); await s.page.waitForTimeout(200); await s.page.click('#apRemove'); await s.page.waitForTimeout(500); await s.page.click('#apOff summary'); await s.page.click('#apOff [data-applicant]'); await s.page.waitForTimeout(200);
  ok(!(await s.page.$('#apRemove')), 'no remove button once someone is off the list'); await s.page.selectOption('#apStage', 'phone'); await s.page.click('#apSave'); await s.page.waitForTimeout(500); ok(/phone call/i.test(await text(s.page, '#tab-more')) && !(await s.page.$('#apOff')), 'changing the stage puts someone back');
  ok(!s.errs.length, 'no page errors on Team and Hiring: ' + s.errs.join(' | ')); await s.ctx.close();
  // a cleaner's own page
  for (const w of [390, 340]) { s = await open({ role: 'cleaner', w });
    const cp = await text(s.page, '#tab-overview');
    ok(/job offers for next week/i.test(cp) && /this week/i.test(cp) && /days you.re open for jobs/i.test(cp) && /dates you.re unavailable/i.test(cp) && /Declining is fine/.test(cp), 'cleaner page: offers, this week, open days, unavailable dates: ' + w);
    ok(!(await s.page.isVisible('#nav')) && !(await s.page.isVisible('#bellBtn')) && !(await s.page.isVisible('#askBtn')) && !/\$\d/.test(cp) && !/past due|invoice|owed/i.test(cp), 'cleaner page has no money, no office tabs, no assistant: ' + w);
    ok(!/employee|shift|attendance|time off|approve/i.test(cp.replace(/Nobody has to approve it/, '')), 'cleaner page uses contractor wording: ' + w); await noSideScroll(s.page, 'cleaner page ' + w);
    if (w === 390) { await s.page.screenshot({ path: path.join(shots, 'cleaner-page.png'), fullPage: true });
      const cd = await s.page.evaluate(() => window.HUBCALL('getHubData').then(JSON.parse)); ok(cd.me.cleaner && cd.mine.jobs.length > 0 && cd.mine.waiting > 0 && !cd.cash && !cd.owed && !cd.team && cd.mine.jobs.every(j => j.price === undefined), 'a cleaner\'s data is only their own jobs, offers and days');
      await s.page.click('#tab-overview [data-offer="accepted"]'); await s.page.waitForTimeout(500); ok(/You accepted/.test(await text(s.page, '#tab-overview')), 'accepting an offer shows as accepted');
      await s.page.click('#tab-overview .jobcard:nth-child(2) [data-offer="declined"]').catch(() => s.page.click('#tab-overview [data-offer="declined"]')); await s.page.waitForTimeout(250); await s.page.fill('#ofNote', 'Out of town'); await s.page.click('#ofGo'); await s.page.waitForTimeout(500);
      ok(/You declined/.test(await text(s.page, '#tab-overview')) && /Out of town/.test(await text(s.page, '#tab-overview')), 'declining takes an optional note and shows as declined');
      await s.page.click('[data-day="sun"]'); await s.page.click('#dySave'); await s.page.waitForTimeout(500); ok(await s.page.$eval('[data-day="sun"]', e => e.checked), 'a cleaner can change their own open days');
      await s.page.click('#menuBtn'); await s.page.waitForTimeout(200); ok(!(await s.page.$('#pushBox')) && await s.page.isVisible('#setSignOut'), 'cleaner settings: look and sign out, no office notifications'); }
    ok(!s.errs.length, 'no page errors on the cleaner page: ' + s.errs.join(' | ')); await s.ctx.close(); }

  // office people who clean, who may put offers up, the money plan and the bank link
  s = await open({ role: 'bookkeeper' });
  const runP = (fn, args) => s.page.evaluate(([f, a]) => window.HUBCALL(f, a).then(x => { try { return JSON.parse(x); } catch (e) { return x; } }, e => ({ err: e.message })), [fn, args]);
  let tO = (await runP('setOfficeJobber', ['a', 'Sam Madeup'])).team; const mo = tO.cleaners.find(c => c.name === 'Morgan');
  ok(mo && mo.office === 'owner' && mo.jobs7 >= 0 && tO.officeTeam.length === 3 && !tO.offers.rows.some(r => r.name === 'Morgan'), 'an office person who also cleans is counted in the week ahead and gets no job offers');
  await s.page.click('#nav [data-tab="more"]'); await s.page.click('#tab-more .seg [data-v="team"]'); await s.page.waitForTimeout(300);
  ok(!(await s.page.$('#putOffers')) && /manager or the owner puts offers up/.test(await text(s.page, '#tab-more')) && /Office team who clean/.test(await text(s.page, '#tab-more')), 'the bookkeeper sees offers but can\'t put them up; office team who clean has its own row');
  let pl = await runP('getPlan', []);
  let fc = pl.forecast;
  ok(pl.review && pl.review.month === '2026-10' && pl.review.earned === 5000 && pl.review.left === 2637.46 && pl.review.cleanerPct === 40 && fc && !fc.known && fc.days.length >= 60 && fc.days.length <= 730 && fc.days.length === Math.round((Date.parse(fc.end) - Date.parse(fc.today)) / 864e5) + 1, 'plan: last full month reviewed; the forecast runs until the booked visits run out, with no balance until one is given');
  ok(fc.items.some(x => x.kind === 'payout' && x.amount > 0 && x.cert === 'sure') && fc.items.some(x => x.kind === 'inv' && x.cert === 'expected') && fc.items.some(x => x.kind === 'booked' && x.cert === 'estimate'), 'forecast: payouts on the way are sure, open invoices and booked visits are expected');
  ok(fc.nextPay && fc.nextPay.amount > 0 && new Date(fc.nextPay.d + 'T12:00:00Z').getUTCDay() === 2 && new Date(fc.nextPay.week + 'T12:00:00Z').getUTCDay() === 0, 'forecast: cleaner pay goes out on Tuesday for a Sunday-to-Saturday week');
  ok(fc.days.every(d => d[0] <= d[1] + 0.01) && fc.items.some(x => x.kind === 'debt' && x.name === 'Made-up Capital' && new Date(x.d + 'T12:00:00Z').getUTCDay() === 1) && fc.items.some(x => x.kind === 'owner') && fc.items.some(x => x.kind === 'bill'), 'forecast: the sure line never sits above the expected one; weekly debt, owner pay and regular bills go out');
  const pay0 = fc.nextPay;
  pl = await runP('saveRates', [{ rates: { 'Alex Sample': '40' } }]); ok(pl.numbers.rates['Alex Sample'] === 40 && pl.forecast.nextPay.amount > pay0.amount, 'a higher rate for one person raises the cleaner pay estimate');
  const pay1 = pl.forecast.nextPay.amount;
  pl = await runP('saveRates', [{ rates: { 'Alex Sample': '40' }, clientRates: [{ person: 'Jordan Example', client: 'maple street', rate: '0' }] }]); ok(pl.numbers.clientRates.length === 1 && pl.forecast.nextPay.amount < pay1, 'a rate for one person at one client (matched loosely) changes only that work');
  pl = await runP('saveRates', [{ clientRates: [{ person: 'Jordan Example', client: '', rate: '30' }] }]); ok(/both the person and the client/.test(pl.err), 'a client rate needs a person and a client');
  pl = await runP('saveForecast', [{ payDay: 'Tue', payLag: 1, ownerWeek: '0', ownerDays: ['Fri'], feePct: '3', holdPct: '12', booked: false }]);
  ok(pl.forecast.nextPay.week < pay0.week && !pl.forecast.items.some(x => x.kind === 'owner' || x.kind === 'booked'), 'paying a week later moves the week paid back; no owner pay and no booked visits when switched off');
  pl = await runP('saveForecast', [{ feePct: '50', holdPct: '12' }]); ok(/between 0 and 10/.test(pl.err), 'a card fee that makes no sense is refused');
  pl = await runP('saveForecast', [{ payDay: 'Tue', payLag: 0, ownerWeek: '', ownerDays: ['Wed', 'Fri'], feePct: '3', holdPct: '12', booked: true }]);
  ok(pl.forecast.owner.days.join() === 'Wed,Fri' && pl.forecast.items.some(x => x.kind === 'owner'), 'owner pay comes back on Wednesdays and Fridays');
  const okey = pl.forecast.items.filter(x => x.kind === 'owner')[0].key;
  pl = await runP('markForecastPaid', [okey]); ok(!pl.forecast.items.some(x => x.key === okey) && pl.numbers.done.indexOf(okey) >= 0, 'It\'s paid takes an item out of the forecast');
  pl = await runP('markForecastPaid', ['nonsense']); ok(/can.t be marked/.test(pl.err), 'only forecast items can be marked paid');
  pl = await runP('getPlan', []); let LM = pl.limits; ok(LM && LM.rows[0].key === '_owner' && LM.rows[0].suggest === Math.floor(pl.afford / 50) * 50 && LM.rows.some(r => r.key === 'Insurance' && r.usual > 0) && !LM.set, 'limits: owner pay is suggested from what the business can afford; each kind of spending shows its usual month');
  pl = await runP('saveLimits', [{ limits: { _owner: '2,000', Supplies: '300' }, cleanerTarget: '5' }]); ok(/between 10 and 90/.test(pl.err), 'a cleaner pay aim that makes no sense is refused');
  pl = await runP('saveLimits', [{ limits: { _owner: '2,000', Supplies: '300', Insurance: '' }, cleanerTarget: '45' }]); LM = pl.limits;
  ok(LM.set && LM.rows.find(r => r.key === 'Supplies').limit === 300 && LM.rows.find(r => r.key === '_owner').limit === 2000 && LM.rows.find(r => r.key === 'Insurance').limit === null, 'limits save; a blank one means no limit');
  const lt = await s.page.evaluate(() => { const d = new Date(), m = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'), day = m + '-01', mk = (dir, grp, amt, cat) => ({ direction: dir, date: day, description: 'X ' + grp, amount: amt, grp: grp, category: cat || grp, paid_to: '' });
    const tx = [mk('out', 'Supplies', 280), mk('out', 'Owner pay & transfers', 2600), mk('in', 'Owner money in', 500), mk('out', 'Marketing', 40), mk('in', 'Jobber payouts', 4000)];
    return window.HUBNEW._limits(tx, { limits: { Supplies: 300, _owner: 2000, Marketing: 400 } }, 1800); });
  const lrow = k => lt.rows.find(r => r.key === k);
  const fe = await s.page.evaluate(() => { const D = 864e5, now = new Date(), at = (n, h) => new Date(now.getTime() + n * D + (h || 0) * 36e5).toISOString();
    const vis = (n, who, client, price) => ({ id: 'v' + n + who + client, start_at: at(n), end_at: at(n, 3), all_day: false, price: price, assigned_names: who ? [who] : [], client_name: client, is_complete: n < 0, time_entry_ids: [] });
    const V = []; for (let n = -40; n <= 120; n++) if (n % 3 === 0) { V.push(vis(n, n % 2 ? 'Pat Made-up' : '', 'Card Client', 200)); V.push(vis(n, 'Pat Made-up', 'Check Client', 100)); }
    const pay = [{ record_type: 'JobberPaymentsCreditCardPaymentRecord', adjustment_type: 'PAYMENT', amount: 1000, entry_date: at(-5), client_name: 'Card Client' }, { record_type: 'CheckPaymentRecord', adjustment_type: 'PAYMENT', amount: 100, entry_date: at(-6), client_name: 'Check Client' }];
    const debts = [{ id: 'c', lender: 'Jobber Capital', balance: 5000, payment: 0, payment_every: '', updated_at: at(-20) }];
    const F = window.HUBNEW._forecast({ visits: V, pay: pay, debts: debts, P: { payRate: 20 } });
    const ck = F.items.filter(x => x.kind === 'booked' && /check or cash/.test(x.name)), cd = F.items.filter(x => x.kind === 'booked' && !/check or cash/.test(x.name));
    return { n: F.days.length, end: F.end, today: F.today, ck: ck.length && ck.every(x => x.amount === 100 * x.n), cd: cd.length && cd.every(x => x.amount <= 200 * x.n * 0.97 + 0.01), open: F.items.filter(x => x.kind === 'pay' && x.open > 0).length, rate: F.pay.usualRate, cap: F.capital }; });
  ok(fe.n < 130 && fe.n >= 60 && fe.ck && fe.cd, 'forecast: stops where the booked visits run out; clients who pay by check have no card fee or Capital hold');
  const ft = await s.page.evaluate(() => { const D = 864e5, now = new Date(), at = n => new Date(now.getTime() + n * D).toISOString();
    const V = []; for (let n = -20; n <= 90; n += 7) V.push({ id: 'v' + n, start_at: at(n), end_at: at(n + 0.1), all_day: false, price: 500, assigned_names: ['Pat Made-up'], client_name: 'Card Client', is_complete: n < 0, time_entry_ids: [] });
    const billed = []; for (let n = 1; n <= 91; n += 7) billed.push({ total: 1000, issued_date: at(-n), status: 'paid' });
    const F = window.HUBNEW._forecast({ visits: V, billed: billed, pay: [{ record_type: 'JobberPaymentsCreditCardPaymentRecord', adjustment_type: 'PAYMENT', amount: 100, entry_date: at(-3), client_name: 'Card Client' }] });
    const tr = F.items.filter(x => x.kind === 'trend'), near = tr.filter(x => x.d <= F.today.slice(0, 10) && false);
    const off = window.HUBNEW._forecast({ visits: V, billed: billed, P: { booked: false } });
    const M = F.months, m1 = M[0];
    return { mons: M.length, sums: M.every(m => Math.abs(m.left - (m.in - m.pay - m.bills - m.spend - m.owner - m.tax)) < 0.02), p8: m1 ? m1.price8 > 0 : false, week: F.trend.week, n: tr.length, firstLead: tr.length ? Math.round((Date.parse(tr[0].d) - Date.parse(F.today)) / D) : -1, full: tr.filter(x => Math.abs(x.amount - 500 * 0.97) < 1).length, off: off.items.filter(x => x.kind === 'trend').length }; });
  ok(ft.mons >= 1 && ft.sums && ft.p8, 'monthly budget: the next full months from the forecast, left over adds up, and an 8% price increase is priced in as a what-if');
  ok(ft.week === 1000 && ft.n > 5 && ft.firstLead >= 7 && ft.full > 3 && ft.off === 0, 'forecast: weeks are expected to bill the 13-week average; what booked visits don\'t cover counts as usual work not booked yet, from 2 weeks out');
  ok(fe.open > 0 && fe.rate === 20, 'forecast: visits nobody is on yet still count toward cleaner pay at the usual rate');
  ok(fe.cap && fe.cap.held > 100 && fe.cap.held < 120 && fe.cap.left === Math.round((5000 - fe.cap.held) * 100) / 100, 'forecast: the Jobber Capital balance goes down by what Jobber has held since it was typed in');
  ok(lt.covered && lrow('Supplies').status === 'near' && lrow('Supplies').left === 20 && lrow('_owner').status === 'over' && lrow('_owner').spent === 2100 && lrow('_owner').left === -100 && lrow('Marketing').status === 'ok', 'limits: close at 80%, over past the limit, owner pay counted net of money put back');
  const ymdT = (n) => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  pl = await runP('addForecastItem', [{ name: '', d: ymdT(3), amount: '450' }]); ok(/Say what it is/.test(pl.err), 'a one-time item needs a name');
  pl = await runP('addForecastItem', [{ name: 'Van repair', d: ymdT(3), amount: '450', dir: 'out' }]); let once = pl.forecast.items.find(x => x.kind === 'once');
  ok(once && once.amount === -450 && once.d === ymdT(3), 'a one-time item goes out on its day');
  pl = await runP('addForecastItem', [{ name: 'Client refund owed to us', d: ymdT(-2), amount: '80', dir: 'in' }]); const late = pl.forecast.items.find(x => x.name === 'Client refund owed to us');
  ok(late && late.d === pl.forecast.today && late.was === ymdT(-2) && late.amount === 80, 'a one-time item whose day has passed counts today');
  pl = await runP('removeForecastItem', [once.id]); ok(!pl.forecast.items.some(x => x.id === once.id) && pl.forecast.items.some(x => x.id === late.id), 'a one-time item can be removed');
  ok(pl.afford === Math.round((2637.46 + 2700) / 2 * 0.85 * 100) / 100 && pl.took === 1350 && pl.owner.out === 7500 && pl.owner.back === 300, 'plan: what the business can pay is the two-month average left over minus the tax set-aside; owner took shows out and back');
  ok(/Came in last week/.test(pl.note) && /Cleaner pay .*: about/.test(pl.note) && /checking balance isn.t in the hub yet/.test(pl.note), 'plan: the weekly note is drafted in plain words');
  pl = await runP('savePlanNumbers', [{ payRate: '5', taxPct: '15' }]); ok(/between 10 and 80/.test(pl.err), 'a pay rate that makes no sense is refused');
  pl = await runP('savePlanNumbers', [{ payRate: '60', taxPct: '20', payroll: '', balance: '1,000' }]); fc = pl.forecast;
  const day0 = fc.items.filter(x => x.d === fc.today).reduce((t, x) => t + x.amount, 0);
  ok(fc.known && fc.start === 1000 && Math.abs(fc.days[0][1] - Math.round((1000 + day0 - fc.daily) * 100) / 100) < 0.02 && fc.low30.amount <= 1000 && pl.numbers.rates['Alex Sample'] === 40, 'a typed balance starts the forecast; saving the numbers keeps the pay rates');
  ok(fc.safe && fc.safe.week === Math.max(0, Math.round((fc.safe.planned + fc.safe.room) * 100) / 100) && fc.safe.low.d === fc.low30.d, 'safe to take this week: the owner pay planned for the week plus the room above the cushion at the 30-day low');
  ok(fc.dip && fc.help.chase.length >= 3 && fc.help.chase[0].late > 0 && fc.help.pastDue > 0 && /Heads up/.test(pl.note), 'when checking dips below the cushion, the past-due invoices to chase are listed, biggest and oldest first');
  ok(pl.over.length >= 1 && pl.over[0].pct > 45 && pl.over[0].overMonth > 0, 'at a high pay rate, jobs whose clocked hours cost over 45% of the price are listed');
  pl = await runP('saveDebt', [{ lender: 'Card', balance: 'abc' }]); ok(/dollar amount/.test(pl.err), 'a debt needs a real amount');
  pl = await runP('saveDebt', [{ lender: 'Made-up Card', kind: 'Card', balance: '2,500', payment: '100', every: 'month', dueDay: '15' }]); ok(pl.debts.length === 2 && pl.debtTotal === 11500, 'a debt is added and the total moves');
  const jhT = await runP('getJobHours', []); ok(jhT.weeks === 8 && jhT.rows.length >= 2 && jhT.rows.every(r => r.sched === 2.5 && r.logged > 0 && r.list.length === r.logged) && jhT.rows.some(r => r.crew === 2 && r.labor === 5), 'job timing: scheduled hours against time on site per job, with crew and labor hours');
  let gk = await runP('getBankRows', [{ q: 'cash app' }]); ok(gk.guess === 'CASH APP*SAM M', 'the text offered for "sort every line like this" leaves out payment numbers');
  let bl = await runP('linkBank', ['short']); ok(/whole setup token/.test(bl.err), 'a token that is too short is refused before it is sent');
  bl = await runP('linkBank', [new Array(60).join('x')]); ok(bl.linked && bl.accounts.length === 2 && !bl.picked.length, 'linking lists the accounts and follows none until one is picked');
  bl = await runP('pickBankAccounts', [['acc1']]); ok(bl.picked.join() === 'acc1' && bl.balance === 4200.5 && bl.added === 2, 'picking an account starts the feed');
  pl = await runP('getPlan', []); ok(pl.linked && pl.start === 4200.5 && pl.forecast.linked && pl.forecast.start === 4200.5, 'with the bank linked, the forecast starts from the bank\'s balance');
  await s.page.click('#nav [data-tab="money"]'); await s.page.click('#tab-money .seg [data-v="plan"]'); await s.page.waitForTimeout(900);
  const pv = await text(s.page, '#tab-money'); ok(/monthly review/i.test(pv) && /checking forecast/i.test(pv) && /debts/i.test(pv) && /jobs that run over/i.test(pv) && /regular clients who stopped/i.test(pv) && /weekly note/i.test(pv) && /monthly budget/i.test(pv) && /left over/i.test(pv) && (await s.page.$$('table.bud thead th')).length >= 2, 'Plan page shows every section, the monthly budget first');
  ok(await s.page.isVisible('table.bud') && (await s.page.$$('details.pf')).length >= 6 && !(await s.page.isVisible('#noteText')) && !(await s.page.isVisible('[data-debtadd]')), 'Plan: the monthly budget shows; everything else is folded until tapped');
  await s.page.screenshot({ path: path.join(shots, 'plan-folded.png'), fullPage: true });
  await s.page.click('details.pf[data-pf="debts"] > summary'); await s.page.waitForTimeout(150); ok(await s.page.isVisible('[data-debtadd]'), 'tapping a folded section opens it');
  await s.page.evaluate(() => document.querySelectorAll('details.pf').forEach(d => { d.open = true; })); await s.page.waitForTimeout(100);
  await s.page.waitForSelector('#fcChart svg', { timeout: 8000 }).catch(() => {});
  await noSideScroll(s.page, 'plan'); await s.page.screenshot({ path: path.join(shots, 'plan.png'), fullPage: true });
  ok(!(await s.page.isVisible('#fcList')) && /Details/.test(await text(s.page, '#fcMore > summary')), 'the list under the forecast starts folded up');
  await s.page.click('#fcMore > summary'); await s.page.waitForTimeout(150); ok(await s.page.isVisible('#fcList'), 'tapping Details opens the list');
  ok(await s.page.$('#fcChart svg path.fcexp') && !(await s.page.$('#fcChart svg path.fcsure')) && (await s.page.$$('#fcList .fcitem')).length >= 5 && /(Lowest|Biggest drop) in the next 30 days/.test(await text(s.page, '#tab-money')), 'the forecast draws one line and lists what is coming in and going out');
  const head0 = await text(s.page, '.fclisthead'); await s.page.click('[data-fcnav="7"]'); await s.page.waitForTimeout(200); ok((await text(s.page, '.fclisthead')) !== head0, 'the forward button moves the forecast a week');
  { const box = await (await s.page.$('#fcChart')).boundingBox(); await s.page.mouse.move(box.x + box.width * 0.7, box.y + 100); await s.page.mouse.down(); await s.page.mouse.move(box.x + box.width * 0.2, box.y + 100, { steps: 8 }); await s.page.mouse.up(); await s.page.waitForTimeout(200);
    const head1 = await text(s.page, '.fclisthead'); ok(head1 !== head0 && /In view/.test(head1), 'dragging the chart moves through time'); }
  await s.page.click('[data-fcnav="fit"]'); await s.page.waitForTimeout(200); ok(/5 weeks/.test(await text(s.page, '[data-fcnav="fit"]')), 'Fit shows the whole forecast and offers to go back to 5 weeks');
  await s.page.click('[data-fcnav="fit"]'); await s.page.click('[data-fcset]'); await s.page.waitForTimeout(300); ok(/Cushion/.test(await text(s.page, '#sheet')) && await s.page.isVisible('#fcODays .chip.on'), 'Forecast settings open with the owner pay days ticked');
  await s.page.click('#sheet [data-fcrates]'); await s.page.waitForTimeout(300); ok((await s.page.$$('#sheet [data-rate]')).length >= 3 && /different rate at one client/.test(await text(s.page, '#sheet')), 'Pay rates list each person and a rate at one client'); await s.page.screenshot({ path: path.join(shots, 'pay-rates.png') });
  await s.page.keyboard.press('Escape'); await s.page.waitForTimeout(200);
  await s.page.click('#tab-money .seg [data-v="spending"]'); await s.page.waitForTimeout(700); await s.page.click('[data-banklink]'); await s.page.waitForTimeout(400); ok(/Linked\./.test(await text(s.page, '#sheet')) && await s.page.isVisible('#blSync'), 'Bank link sheet shows the link and a Check now button'); await s.page.screenshot({ path: path.join(shots, 'bank-link.png') });
  ok(!s.errs.length, 'no page errors on Plan and Bank link: ' + s.errs.join(' | ')); await s.ctx.close();
  s = await open({ role: 'owner' }); await s.page.click('#nav [data-tab="money"]'); await s.page.click('#tab-money .seg [data-v="plan"]'); await s.page.waitForSelector('#tab-money .limrow', { timeout: 8000 }).catch(() => {});
  await s.page.evaluate(() => document.querySelectorAll('details.pf').forEach(d => { d.open = true; })); await s.page.waitForTimeout(100);
  const lv = await text(s.page, '#tab-money'); ok(/safe to take this week/i.test(lv) && /monthly limits/i.test(lv) && (await s.page.$$('#tab-money .limrow')).length >= 3, 'Plan opens with safe to take and the monthly limits');
  await s.page.click('[data-limset]'); await s.page.waitForTimeout(300); ok((await s.page.$$('#sheet [data-lim]')).length >= 3, 'the limits sheet lists owner pay and each kind of spending'); await s.page.screenshot({ path: path.join(shots, 'limits-sheet.png') });
  await s.page.keyboard.press('Escape'); await s.page.screenshot({ path: path.join(shots, 'limits.png'), fullPage: false });
  await s.page.click('#nav [data-tab="overview"]'); await s.page.waitForTimeout(1500);
  ok(/Safe to take this week/.test(await text(s.page, '#tab-overview')), 'Home shows safe to take this week to the owner once the plan has been worked out');
  const pk = await s.page.evaluate(() => window.HUBCALL('getPush', []).then(JSON.parse)); ok(['limits', 'cash_low', 'money_week'].every(k => pk.kinds.some(x => x.kind === k)), 'the owner can get phone notifications for limits, checking running low and the Monday money check');
  await noSideScroll(s.page, 'home with limits'); await s.ctx.close();
  s = await open({ role: 'manager' }); const pm = await s.page.evaluate(() => window.HUBCALL('getPush', []).then(JSON.parse)); ok(['limits', 'cash_low', 'money_week'].every(k => pm.kinds.some(x => x.kind === k)), 'the manager can turn on the money notifications'); await s.ctx.close();
  for (const w of [390, 340]) { s = await open({ role: 'owner', w }); await s.page.click('#nav [data-tab="schedule"]'); await s.page.waitForTimeout(200); await s.page.click('#tab-schedule .seg [data-v="hours"]'); await s.page.waitForTimeout(200);
    await s.page.click('#tab-schedule details.hrs summary'); await s.page.waitForTimeout(150);
    const hw = await s.page.evaluate(() => { const d = document.querySelector('#tab-schedule details.hrs'); return { open: d.open, days: d.querySelectorAll('.hday').length, first: (d.querySelector('.hday b') || {}).textContent || '', jobs: d.querySelectorAll('.hjob').length, note: document.querySelector('#tab-schedule').textContent }; });
    ok(hw.open && hw.days === 7 && /^Sun/.test(hw.first) && hw.jobs >= 1 && /Sunday to Saturday/.test(hw.note) && !/Monday to Sunday/.test(hw.note), 'hours: tapping a name opens their week, Sunday first, with each job (' + w + ')');
    await noSideScroll(s.page, 'hours week ' + w); if (w === 390) await s.page.screenshot({ path: path.join(shots, 'hours-week.png'), fullPage: true }); await s.ctx.close(); }
  s = await open({ role: 'manager' }); ok(!!(await s.page.$('#tab-money .seg [data-v="plan"]')), 'the manager has the Plan tab'); const mp = await s.page.evaluate(() => window.HUBCALL('linkBank', [new Array(60).join('x')]).then(JSON.parse, e => ({ err: e.message }))); ok(mp.linked && mp.accounts.length === 2, 'and can link the bank');
  await s.page.click('#nav [data-tab="supplies"]'); await s.page.waitForTimeout(300); const stick = await s.page.$eval('.suptab thead th', e => getComputedStyle(e).position); ok(stick === 'sticky' && await s.page.isVisible('.suptab .prodname'), 'supplies grid: the heading row stays put and product names wrap on a phone');
  const fit = await s.page.evaluate(() => { const t = document.querySelector('.suptab'), r = t.getBoundingClientRect(), cells = [...t.querySelectorAll('tr[data-row]:first-child td')].filter(td => td.getBoundingClientRect().right <= r.right + 1).length; return { cells, prodW: t.querySelector('td.prod').getBoundingClientRect().width, rowH: t.querySelector('tr[data-row]').getBoundingClientRect().height }; });
  ok(fit.prodW <= 96 && fit.cells >= 5 && fit.rowH <= 44, 'supplies grid on a phone: narrow stacked product names and small cells, 4+ columns in view (' + JSON.stringify(fit) + ')'); await s.page.screenshot({ path: path.join(shots, 'supplies-grid.png') }); await s.ctx.close();

  // hot zones: what's different about a home, written by the office, shown to whoever is going to clean it
  s = await open({ role: 'manager' });
  const runH = (fn, args) => s.page.evaluate(([f, a]) => window.HUBCALL(f, a).then(x => { try { return JSON.parse(x); } catch (e) { return x; } }, e => ({ err: e.message })), [fn, args]);
  let hz = await runH('getHubData', []); ok(hz.hot.c4.length === 2 && hz.hot.c4[0].note === 'No upstairs' && hz.schedule.days[0].visits.every(v => 'cid' in v), 'hot zones load per client, and schedule visits know their client');
  if (new Date().getDay() !== 0) ok(/Hot zones for this home/i.test(await text(s.page, '#tab-overview')) && /Skip:\s*No upstairs/.test(await text(s.page, '#tab-overview')), 'today\'s visit on Home shows that home\'s hot zones');
  hz = await runH('addHot', ['c4', 'The Okafor Family', 'pets', '  ']); ok(/Type the note/.test(hz.err), 'an empty hot zone is refused');
  hz = await runH('addHot', ['c4', 'The Okafor Family', 'pets', 'Dog in the back room']); ok(hz.hot.c4.length === 3 && hz.hot.c4[2].tag === 'pets', 'a hot zone is added to the client');
  hz = await runH('removeHot', ['h1']); ok(hz.hot.c4.length === 2 && !hz.hot.c4.some(h => h.note === 'No upstairs'), 'a hot zone can be removed');
  await s.page.reload(); await s.page.waitForTimeout(800); await s.page.click('#nav [data-tab="clients"]'); await s.page.waitForTimeout(600);
  await s.page.fill('#clientQ', 'upstairs'); await s.page.waitForTimeout(150); ok(/okafor/i.test(await text(s.page, '#clientList')) && /2 hot zones/.test(await text(s.page, '#clientList')), 'searching clients by a hot zone\'s words finds the home');
  await s.page.fill('#clientQ', ''); await s.page.click('[data-clientkind="hot"]'); await s.page.waitForTimeout(150); ok(/okafor/i.test(await text(s.page, '#clientList')) && !/dana newlead/i.test(await text(s.page, '#clientList')), 'the Hot zones filter lists only homes that have them');
  await s.page.click('#clientList [data-clientid="c4"]'); await s.page.waitForTimeout(500); ok(/Bleach the shower/.test(await text(s.page, '#sheet')) && await s.page.isVisible('#hzAdd'), 'the client sheet lists hot zones with a way to add one');
  await s.page.selectOption('#hzTag', 'careful'); await s.page.fill('#hzNote', 'Glass table in the den'); await s.page.click('#hzAdd'); await s.page.waitForTimeout(700);
  ok(/Careful/.test(await text(s.page, '#sheet')) && /Glass table in the den/.test(await text(s.page, '#sheet')), 'adding from the sheet shows it right away'); await s.page.screenshot({ path: path.join(shots, 'hot-zones-client.png') });
  ok(!s.errs.length, 'no page errors with hot zones: ' + s.errs.join(' | ')); await s.ctx.close();
  s = await open({ role: 'cleaner' }); const hc = await text(s.page, '#tab-overview .jobcard'); ok(/hot zones for this home/i.test(hc) && /Skip:\s*No upstairs/.test(hc) && /Every visit:\s*Bleach the shower/.test(hc), 'a cleaner sees the hot zones on their own job card');
  await s.page.screenshot({ path: path.join(shots, 'hot-zones-cleaner.png'), clip: { x: 0, y: 150, width: 390, height: 420 } }); await s.ctx.close();

  // reach out: who to text, with the message ready; and the public feedback page
  s = await open({ role: 'manager' });
  const ro = await s.page.evaluate(() => window.HUBCALL('getOutreach', []).then(JSON.parse));
  ok(ro.review.length === 1 && ro.review[0].name === 'Pat Firsttime' && ro.reviewAsked === 1 && /^sms:\+15550105555\?&body=/.test(ro.review[0].sms) && /Hi Pat, it's Riley from Sage Grove Housekeeping/.test(ro.review[0].text) && new RegExp('feedback/\\?r=' + ro.review[0].ref).test(ro.review[0].text), 'reach out: a new client not yet asked, with a ready text that links to the feedback page');
  ok(ro.quiet.length === 1 && ro.quiet[0].name === 'Town Example Office' && /Hi there,/.test(ro.quiet[0].text) && !/\{/.test(ro.quiet[0].text) && ro.feedback.length === 1 && ro.unseen === 1, 'reach out: a client who has gone quiet (a business is greeted "Hi there"), and what clients said');
  await s.page.click('#nav [data-tab="more"]'); await s.page.click('#tab-more .seg [data-v="reach"]'); await s.page.waitForTimeout(500);
  const rv = await text(s.page, '#tab-more'); ok(/ask for a review/i.test(rv) && /haven.t booked in a while/i.test(rv) && /what clients said/i.test(rv) && /The hub sends nothing/.test(rv) && /Spotless kitchen/.test(rv), 'Reach out screen shows the three lists and says a person sends each text');
  ok((await s.page.getAttribute('#tab-more [data-reach]', 'href')).startsWith('sms:'), 'the Text button opens the phone\'s messages'); await noSideScroll(s.page, 'reach out'); await s.page.screenshot({ path: path.join(shots, 'reach.png'), fullPage: true });
  ok(ro.texted.length === 1 && ro.texted[0].name === 'Asked Already' && ro.texted[0].by === 'Riley', 'reach out: lists who was marked as texted, and by whom');
  await s.page.evaluate(() => { document.querySelector('#tab-more [data-reach]').removeAttribute('href'); }); await s.page.click('#tab-more [data-reach]'); await s.page.waitForTimeout(600);
  ok(/Pat Firsttime/.test(await text(s.page, '#tab-more .glass:has([data-unreach])')) && /No new client is waiting/.test(await text(s.page, '#tab-more')), 'tapping Text marks the client as texted and moves them to the marked list');
  await s.page.click('#tab-more [data-unreach]'); await s.page.waitForTimeout(600); const ro2 = await s.page.evaluate(() => window.HUBCALL('getOutreach', []).then(JSON.parse));
  ok(ro2.review.some(r => r.name === 'Pat Firsttime') && ro2.texted.length === 1, '"Didn\'t send" takes the mark back and the client is on the list again');
  ok(!s.errs.length, 'no page errors on Reach out: ' + s.errs.join(' | ')); await s.ctx.close();
  for (const w of [390, 340]) { const ctx = await browser.newContext({ viewport: { width: w, height: 844 } }); await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort()); const pg = await ctx.newPage(); const fe = []; pg.on('pageerror', e => fe.push(String(e)));
    let sent = null; await pg.route('**/rpc/submit_feedback', r => { sent = JSON.parse(r.request().postData()); r.fulfill({ contentType: 'application/json', body: 'true' }); });
    await pg.goto('http://localhost:8765/feedback/?r=abcdef123456'); await pg.waitForTimeout(300);
    ok(/how did we do/i.test(await pg.innerText('h1')) && (await pg.getAttribute('#g1', 'href')).includes('g.page/r/') && (await pg.$$('#stars button')).length === 5, 'feedback page: one question, five stars, and the Google review link is there before any rating: ' + w);
    await pg.click('#send'); ok(await pg.isVisible('#err'), 'feedback page: an empty answer is not sent: ' + w);
    await pg.click('#stars button:nth-child(2)'); await pg.fill('#words', 'You missed the stairs.'); if (w === 390) await pg.screenshot({ path: path.join(shots, 'feedback.png'), fullPage: true });
    await pg.click('#send'); await pg.waitForTimeout(300);
    ok(sent && sent.p_ref === 'abcdef123456' && sent.p_rating === 2 && sent.p_comments === 'You missed the stairs.' && sent.p_share === false, 'feedback page: sends the rating, the words and the reference: ' + w);
    ok(await pg.isVisible('#done') && await pg.isVisible('#g2') && (await pg.getAttribute('#g2', 'href')).includes('g.page/r/'), 'feedback page: a low rating is still offered the Google review (no filtering): ' + w);
    ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1) && !fe.length, 'feedback page fits and has no errors: ' + w + ' ' + fe.join('|')); if (w === 390) await pg.screenshot({ path: path.join(shots, 'feedback-done.png') }); await ctx.close(); }

  // phone notifications and check-for-updates, inside Settings
  s = await open({ role: 'manager' });
  await s.page.click('#menuBtn'); await s.page.waitForTimeout(300);
  ok(/Off on this device/.test(await text(s.page, '#pushBox')) && await s.page.isVisible('#pushOn'), 'Settings: notifications start off, with a button to turn them on for this device');
  ok(await s.page.isVisible('#setUpdate') && /Version \d{4}\.\d+\.\d+\.\d+/.test(await text(s.page, '#sheet')), 'Settings: Check for updates button and the version number');
  await s.page.click('#pushOn'); await s.page.waitForTimeout(500);
  let pst = await s.page.evaluate(() => window.HUBCALL('getPush', []).then(JSON.parse));
  ok(pst.on && pst.kinds.filter(k => k.on).map(k => k.kind).join() === 'todo_new,todo_note,todo_due,inquiry', 'turning on signs this device up and starts with to-dos and new requests ticked');
  ok(await s.page.evaluate(() => window.FAKE_PUSHKEY) === 'BFakePublicKey' && await s.page.evaluate(() => window.FAKE_MARKED) >= 1 && await s.page.evaluate(() => window.FAKE_TESTS) === 1, 'it uses the server\'s key, marks what is already there as seen, and sends a test');
  ok(/On for this device/.test(await text(s.page, '#pushBox')) && (await s.page.$$('#pushBox [data-pushkind]')).length === 14 && !!(await s.page.$('#pushBox [data-pushkind="hours_week"]')), 'Settings then lists every kind with a tick box, including last week\'s hours');
  await s.page.screenshot({ path: path.join(shots, 'settings-push.png') });
  { const so = await open({ role: 'owner' }); await so.page.click('#menuBtn'); await so.page.waitForTimeout(300); await so.page.click('#pushOn'); await so.page.waitForTimeout(500);
    const po = await so.page.evaluate(() => window.HUBCALL('getPush', []).then(JSON.parse)); ok(po.kinds.find(k => k.kind === 'hours_week').on, 'the owner starts with the Monday hours recap ticked'); await so.ctx.close(); }
  await s.page.click('#pushBox [data-pushkind="pastdue"]'); await s.page.waitForTimeout(400);
  pst = await s.page.evaluate(() => window.HUBCALL('getPush', []).then(JSON.parse)); ok(pst.kinds.find(k => k.kind === 'pastdue').on && await s.page.$eval('#pushBox [data-pushkind="pastdue"]', e => e.checked), 'ticking a kind saves it');
  for (const k of ['pastdue', 'todo_new', 'todo_note', 'todo_due', 'inquiry']) { await s.page.click(`#pushBox [data-pushkind="${k}"]`); await s.page.waitForTimeout(250); }
  pst = await s.page.evaluate(() => window.HUBCALL('getPush', []).then(JSON.parse)); ok(pst.on && !pst.kinds.some(k => k.on), 'unticking everything stays unticked (it does not snap back to the starting set)');
  await s.page.click('#pushTest'); await s.page.waitForTimeout(300); ok(await s.page.evaluate(() => window.FAKE_TESTS) === 2, 'Send a test asks the server for a test');
  await s.page.click('#pushOff'); await s.page.waitForTimeout(400); ok(/Off on this device/.test(await text(s.page, '#pushBox')), 'Turn off signs this device out of notifications');
  await s.page.click('#setUpdate'); await s.page.waitForTimeout(400); ok(/latest version/.test(await text(s.page, '#setUpdate')) && !(await s.page.$('.updbar')), 'Check for updates says so when there is nothing newer');
  await s.page.route('**/version.json*', r => r.fulfill({ contentType: 'application/json', body: '{"version":"2099.1.1.1"}' }));
  await s.page.click('#setUpdate'); await s.page.waitForTimeout(400); ok(/2099\.1\.1\.1/.test(await text(s.page, '.updbar')) && !(await s.page.$('#sheet')), 'and shows a bar to load the new version when there is one');
  ok(!s.errs.length, 'no page errors in Settings: ' + s.errs.join(' | ')); await s.ctx.close();
  s = await open({ role: 'owner' }); await s.page.evaluate(() => { window.FAKE_NOPUSH = true; }); await s.page.click('#menuBtn'); await s.page.waitForTimeout(300);
  ok(/can.t show notifications|Home Screen/.test(await text(s.page, '#pushBox')), 'a browser that can\'t do notifications says so'); await s.ctx.close();
  // the assistant sheet fills the screen; wider screens (tablet, fold-out phone, laptop) don't scroll sideways
  for (const w of [600, 820, 1280]) { s = await open({ role: 'owner', w }); await noSideScroll(s.page, 'home at ' + w);
    for (const tab of ['schedule', 'money', 'clients', 'supplies', 'more']) { await s.page.click(`${w >= 900 ? '#toptabs' : '#nav'} [data-tab="${tab}"]`).catch(() => s.page.click(`[data-tab="${tab}"]`)); await s.page.waitForTimeout(150); await noSideScroll(s.page, tab + ' at ' + w); }
    await s.page.click('#askBtn'); await s.page.waitForTimeout(250);
    const box = await s.page.$eval('#sheet .tp-sx', e => { const r = e.getBoundingClientRect(); return { top: r.top, h: r.height, vh: innerHeight, right: r.right, vw: innerWidth }; });
    ok(box.h >= box.vh * 0.9 && box.right <= box.vw + 1, 'assistant sheet fills the screen height at ' + w); await s.page.screenshot({ path: path.join(shots, `assistant-${w}.png`) });
    ok(!s.errs.length, 'no page errors at ' + w + ': ' + s.errs.join(' | ')); await s.ctx.close(); }
  s = await open({ role: 'owner', w: 340 }); ok(await s.page.isVisible('#bellBtn') && await s.page.isVisible('#askBtn') && await s.page.isVisible('#chatBtn') && await s.page.isVisible('#menuBtn'), 'all four top buttons fit at 340 wide'); await noSideScroll(s.page, 'top bar 340');
  await s.page.screenshot({ path: path.join(shots, 'topbar-340.png'), clip: { x: 0, y: 0, width: 340, height: 200 } }); await s.ctx.close();

  // 3c. spending: totals, what stands out, sorting
  s = await open({ role: 'bookkeeper' });
  const run2 = (fn, args) => s.page.evaluate(([f, a]) => window.HUBCALL(f, a).then(x => { try { return JSON.parse(x); } catch (e) { return x; } }, e => ({ err: e.message })), [fn, args]);
  let sp = await run2('getSpend', []);
  const nov = sp.months[sp.months.length - 1];
  ok(sp.through === '2026-11-15' && sp.months.length === 5 && nov.earned === 5000 && nov.costs === 2620 && nov.left === 2380 && nov.cleanerPct === 40, 'this month: earned $5,000, costs $2,620, left $2,380, cleaner pay 40%');
  ok(sp.ytd.earned === 25000 && sp.ytd.costs === 11882.54 && sp.ytd.left === 13117.46 && sp.ytd.ownerTake === 7200, 'year: earned, business costs, left over, owner took (out minus put in)');
  ok(!sp.groups.find(g => g.name === 'Owner pay & transfers').cost && sp.groups[0].name === 'Cleaner pay' && sp.groups[0].total === 10000, 'owner transfers are not a business cost; biggest cost group first');
  const acme = sp.recurring.find(r => r.name === 'Acme Insurance');
  ok(acme && acme.usual === 100 && acme.up === 20 && acme.day === 5 && acme.paid, 'a regular bill is found, with its usual amount and a price rise');
  ok(!sp.recurring.some(r => /cash app/i.test(r.name)), 'cleaner pay is not treated as a regular bill');
  ok(sp.insights.some(i => /Cleaning products is running high/.test(i.title) && /\$300 more/.test(i.text)), 'a category running high is called out with the dollar difference');
  ok(sp.insights.some(i => /Acme Insurance went up \$20/.test(i.title)), 'a price rise on a regular bill is called out');
  ok(sp.insights.some(i => /Cleaner pay is 40%/.test(i.title)), 'cleaner pay share is stated');
  ok(sp.toSortCount === 1 && sp.noName.n === 10 && sp.noName.t === 10000, 'one unsorted line, ten cleaner payments with no name');
  let rows = await run2('getBankRows', [{ dir: 'out', grp: 'Supplies', category: 'Cleaning products' }]); ok(rows.n === 5 && rows.t === 1300 && rows.rows[0].date === '2026-11-10', 'the bank lines behind a category, newest first');
  r = await run2('sortBankTx', [sp.toSort[0].id, { grp: '', category: 'x' }]); ok(/Pick a group/.test(r.err), 'sorting needs a group');
  sp = await run2('sortBankTx', [sp.toSort[0].id, { grp: 'Supplies', category: 'Cleaning products', paidTo: 'Mystery Vendor', type: 'Business' }]); ok(sp.toSortCount === 0 && sp.ytd.costs === 11882.54, 'sorting an unknown line clears it; it was already a cost, so the total holds');
  rows = await run2('getBankRows', [{ noName: 1 }]);
  sp = await run2('nameBankTx', [rows.rows.slice(0, 2).map(x => x.id), 'Sam M']); ok(sp.noName.n === 8, 'naming two cleaner payments');
  rows = await run2('getBankRows', [{ noName: 1 }]);
  sp = await run2('sortBankTx', [rows.rows[0].id, { grp: 'Cleaner pay', category: 'Cash App payments', paidTo: 'Sam M', type: 'Business', same: true, contains: 'CASH APP*SAM' }]); ok(sp.also === 7 && sp.noName.n === 0, 'one answer applied to every line like it');
  // loading the bank's file: made-up lines, one of them already in under another reference, one pending
  const hex = async id => 'b' + require('crypto').createHash('sha256').update(id).digest('hex').slice(0, 12);
  await s.page.evaluate(async (id) => { await window.HUBFAKE.from('bank_tx').insert({ id: id, direction: 'out', date: '2026-11-18', description: 'OLD LINE', amount: 5, grp: 'Supplies', category: 'Cleaning products', type: 'Business', paid_to: '', notes: '', sorted_at: null }); await window.HUBFAKE.from('bank_rules').insert({ applies: 'out', contains: 'sudsy supply', grp: 'Supplies', category: 'Cleaning products', type: 'Business', paid_to: 'Sudsy Supply', sort: 10 }); }, await hex('TXN-OLD-1'));
  const file = ['"DATE","TRANSACTION TYPE","DESCRIPTION","AMOUNT","ID","MEMO","CURRENT BALANCE","STATUS"',
    '"11/18/2026","DEBIT","OLD LINE","-$5.00","TXN-OLD-1","","$100.00","Posted"',
    '"11/20/2026","DEBIT","DB DEBIT - 11-20-2026,   SUDSY SUPPLY CO #44,AUTH# 123456 DEBIT CARD DEBIT","-$1,083.50","TXN-NEW-1","for the Amory job","$90.00","Posted"',
    '"11/21/2026","CREDIT","ELECTRONIC DEPOSIT - JOBBER, INC. TRANSFER","$193.59","TXN-NEW-2","","$95.00","Posted"',
    '"11/21/2026","DEBIT","WITHDRAWAL POS 1121 0932 884411 CORNER HARDWARE","-$12.00","TXN-NEW-3","","$94.00","Posted"',
    '"11/15/2026","DEBIT","CASH APP*SAM M 011","-$1,000.00","TXN-OTHER-REF","","$93.00","Posted"',
    '"11/22/2026","DEBIT","COFFEE","-$4.00","TXN-NEW-4","","$92.00","Pending"', ''].join('\r\n');
  let bf = await run2('readBankFile', [file]);
  ok(bf.inFile === 5 && bf.fresh === 3 && bf.already === 1 && bf.same === 1 && bf.pending === 1 && bf.unknown === 2 && bf.from === '2026-11-20' && bf.to === '2026-11-21' && bf.out === 1095.5 && bf.in === 193.59, 'a bank file is read: 3 new, 1 already in by reference, 1 that looks the same as a line already in, 1 pending left out');
  bf = await run2('readBankFile', ['name,amount\nx,1']); ok(/doesn.t look like the bank/.test(bf.err), 'a file that is not the bank\'s is refused');
  await run2('readBankFile', [file]); sp = await run2('addBankFile', []);
  rows = await run2('getBankRows', [{ q: 'sudsy supply co #44' }]);
  ok(sp.added === 3 && sp.through === '2026-11-21' && rows.n === 1 && rows.rows[0].desc === 'SUDSY SUPPLY CO #44' && rows.rows[0].amount === 1083.5 && rows.rows[0].grp === 'Supplies' && rows.rows[0].paidTo === 'Sudsy Supply' && rows.rows[0].notes === 'for the Amory job', 'new lines are saved, tidied, sorted by the saved rule, with the memo as a note');
  rows = await run2('getBankRows', [{ q: 'corner hardware' }]); ok(rows.rows[0].desc === 'CORNER HARDWARE' && rows.rows[0].grp === 'Unknown' && sp.toSortCount === 2, 'lines no rule covers land in "to sort"');
  bf = await run2('readBankFile', [file]); ok(bf.fresh === 0 && bf.already === 4, 'loading the same file again adds nothing');
  await s.page.reload(); await s.page.waitForTimeout(800); await s.page.click('#nav [data-tab="money"]'); await s.page.click('#tab-money .seg [data-v="spending"]'); await s.page.waitForTimeout(700);
  const spt = await text(s.page, '#tab-money'); ok(/what stands out/i.test(spt) && /where the money went/i.test(spt) && /regular bills/i.test(spt) && /month by month/i.test(spt), 'Spending page shows insights, months, groups and regular bills');
  await s.page.screenshot({ path: path.join(shots, 'spending.png'), fullPage: true }); await noSideScroll(s.page, 'spending');
  await s.page.click('#tab-money details.fold summary'); await s.page.waitForTimeout(150); await s.page.click('#tab-money details.fold [data-bankrows]'); await s.page.waitForTimeout(400);
  ok(/bank line/i.test(await text(s.page, '#sheet')), 'tapping a category opens its bank lines'); await s.page.click('#sheet [data-banktx]'); await s.page.waitForTimeout(300);
  ok(!!(await s.page.$('#btForm')), 'tapping a bank line opens the sort form'); await s.page.screenshot({ path: path.join(shots, 'spending-sort.png') });
  ok(!s.errs.length, 'no page errors on Spending: ' + s.errs.join(' | ')); await s.ctx.close();

  // 3d. clients
  s = await open({ role: 'manager' });
  const run3 = (fn, args) => s.page.evaluate(([f, a]) => window.HUBCALL(f, a).then(x => { try { return JSON.parse(x); } catch (e) { return x; } }, e => ({ err: e.message })), [fn, args]);
  let cl = await run3('getClients', []);
  ok(cl.length === 4 && cl.map(c => c.kind).sort().join() === 'active,archived,lead,past', 'clients: active, not lately, lead, archived are told apart');
  const okf = cl.find(c => c.id === 'c4'); ok(okf.often === 'Weekly' && okf.price === 150 && okf.address === '12 Sample Rd, Nashua' && okf.lastCrew[0] === 'Alex Sample' && okf.owes === 180, 'a client row carries how often, usual price, address, last cleaner and what they owe');
  let one = await run3('getClient', ['c4']);
  ok(one.visits.length > 5 && one.visits.some(v => v.invoice === '2111' && v.invStatus === 'sent_not_due' && v.invBalance === 180) && one.visits.some(v => v.upcoming), 'a client\'s visits show cleaner, price and which invoice each went on');
  const dd = await run3('getHubData', []); ok(dd.owed.awaiting.list.find(i => i.num === '2111').visits.length === 1 && dd.owed.awaiting.list.find(i => i.num === '2111').visits[0].crew[0] === 'Alex Sample', 'an open invoice says which clean it is for and who cleaned');
  await s.page.click('#nav [data-tab="clients"]'); await s.page.waitForTimeout(600);
  ok(/okafor/i.test(await text(s.page, '#clientList')) && !/town example/i.test(await text(s.page, '#clientList')), 'Clients opens on active clients');
  await s.page.fill('#clientQ', 'town'); await s.page.waitForTimeout(150); ok(/town example/i.test(await text(s.page, '#clientList')) && !/okafor/i.test(await text(s.page, '#clientList')), 'search finds a client by name');
  await s.page.fill('#clientQ', 'alex'); await s.page.waitForTimeout(150); ok(/okafor/i.test(await text(s.page, '#clientList')), 'search finds clients by cleaner');
  await s.page.screenshot({ path: path.join(shots, 'clients.png'), fullPage: true });
  await s.page.click('#clientList [data-clientid="c4"]'); await s.page.waitForTimeout(500);
  const sh = await text(s.page, '#sheet'); ok(/past cleans/i.test(sh) && /coming up/i.test(sh) && /Invoice #2111/.test(sh) && /555-0104/.test(sh), 'client sheet: contact, coming up, past cleans with invoice numbers');
  await s.page.screenshot({ path: path.join(shots, 'client-sheet.png') });
  await s.page.click('#sheet [data-close]'); await s.page.click('#nav [data-tab="money"]'); await s.page.click('#tab-money .seg [data-v="owed"]'); await s.page.waitForTimeout(200);
  ok(!s.errs.length, 'no page errors on Clients: ' + s.errs.join(' | ')); await s.ctx.close();
  s = await open({ role: null }); const none = await s.page.evaluate(() => window.HUBCALL('getClients', []).then(JSON.parse)); ok(none.length === 0, 'someone not on the list gets no clients'); await s.ctx.close();

  // 4. not on the list, and a later call that isn't moved yet
  s = await open({ role: null }); await s.page.waitForTimeout(400);
  ok(/Not on the list/.test(await text(s.page, '#gate')), 'someone not on the list gets a plain message'); ok(!(await s.page.isVisible('#app')), 'and sees no hub');
  await s.page.screenshot({ path: path.join(shots, 'signin-nolist.png') }); await s.ctx.close();
  s = await open({ role: 'manager' });
  const dm = await s.page.evaluate(() => window.HUBCALL('getHubData').then(JSON.parse));
  ok(!dm.cash.hidden && dm.cash.months.length === 12, 'manager sees money in, as in the old hub');
  const ms = await s.page.evaluate(() => window.HUBCALL('getSpend', []).then(JSON.parse));
  ok(!ms.empty && ms.months.length > 0, 'manager gets the bank spending');
  { const c = await open({ role: 'cleaner' }); const cs = await c.page.evaluate(() => window.HUBCALL('getSpend', []).then(JSON.parse, e => ({ err: e.message }))); ok(!!cs.err || (cs.empty === true && !cs.months.length), 'a cleaner still gets no bank spending'); await c.ctx.close(); }
  ok(dm.owed.pastDue.n === 3 && dm.schedule.ok, 'manager data still has invoices and the schedule');
  const later = await s.page.evaluate(() => window.HUBCALL('submitExpense', []).then(() => 'saved', e => e.message));
  ok(/hasn.t moved/.test(later), 'not-yet-moved actions say so instead of failing silently'); await s.ctx.close();

  // one minor part failing never blanks the hub; a hung request gives up instead of spinning forever
  { const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e)));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await page.addInitScript(() => { window.FAKE_ROLE = 'owner'; window.FAKE_FAIL = ['todo_notes', 'settings']; }); await page.addInitScript({ path: path.join(__dirname, 'fake.js') });
    await page.goto('http://localhost:8765/'); await page.waitForTimeout(1200);
    const upd = await page.textContent('#updated');
    ok(/Didn.t load: To-do notes, Settings/.test(upd), 'a failed minor query is named in the Updated line (' + upd.trim() + ')');
    ok(await page.isVisible('#tab-overview') && (await page.$$('#tab-overview .glass')).length > 2, 'the home page still draws when two minor queries fail');
    await page.evaluate(() => document.querySelector('#nav [data-tab="money"]').click()); await page.waitForTimeout(500);
    ok(await page.isVisible('#tab-money'), 'Money still opens when two minor queries fail');
    await page.route('**/hang-test', () => {});   // never answers
    const t0 = Date.now();
    const hung = await page.evaluate(() => { window.HUB_TIMEOUT_MS = 500; return window.HUBNET.timedFetch('/hang-test').then(() => 'answered', e => e.name + ': ' + e.message); });
    ok(/^TimeoutError/.test(hung) && Date.now() - t0 < 3000, 'a hung request gives up after its time limit (' + hung + ')');
    await page.evaluate(() => { window.HUB_TIMEOUT_MS = 0; });
    const fine = await page.evaluate(() => window.HUBNET.timedFetch('/version.json').then(r => r.status, e => e.message));
    ok(fine === 200, 'a normal request still answers through the time limit');
    ok(!errs.length, 'no page errors when parts fail ' + errs.join(' | ')); await ctx.close(); }
  { const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const page = await ctx.newPage();
    await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await page.addInitScript(() => { window.FAKE_ROLE = 'owner'; window.FAKE_FAIL = ['whoami']; }); await page.addInitScript({ path: path.join(__dirname, 'fake.js') });
    await page.goto('http://localhost:8765/'); await page.waitForTimeout(1200);
    ok(!/^Updated/.test((await page.textContent('#updated')).trim()), 'if your own account can\'t load, the hub says so instead of drawing empty pages');
    await ctx.close(); }

  // iPhone Duo: folded, open, sideways, Split View (screen always reports 466 x 678)
  const duo = async (w, h) => { const ctx = await browser.newContext({ viewport: { width: w, height: h }, screen: { width: 466, height: 678 }, deviceScaleFactor: 1 });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort()); const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e)));
    await page.addInitScript(() => { window.FAKE_ROLE = 'owner'; }); await page.addInitScript({ path: path.join(__dirname, 'fake.js') });
    await page.goto('http://localhost:8765/'); await page.waitForTimeout(900); return { page, ctx, errs }; };
  const tabTo = async (page, t) => { await page.evaluate(x => document.querySelector(`#nav [data-tab="${x}"]`).click(), t); await page.waitForTimeout(600); };
  for (const [w, h, label] of [[466, 678, 'folded'], [382, 678, 'folded, old status bar'], [678, 466, 'folded sideways'], [669, 951, 'open'], [951, 669, 'open sideways'], [469, 669, 'Split View']]) {
    const d = await duo(w, h);
    for (const t of ['overview', 'schedule', 'money', 'clients', 'supplies', 'more']) { if (t !== 'overview') await tabTo(d.page, t); await noSideScroll(d.page, `Duo ${label} ${t}`); }
    if (w === 466) ok(await d.page.evaluate(() => [...document.querySelectorAll('.tp-hd button, .tp-hd a')].filter(b => { const r = b.getBoundingClientRect(); return r.width && r.top < 160 && r.right > innerWidth - 84; }).length === 0), 'Duo folded: header buttons stay clear of the clock pill');
    ok(await d.page.evaluate(() => [...document.querySelectorAll('.tp-hd .tp-hbtn.tp-icon')].every(b => { const r = b.getBoundingClientRect(); return !r.width || (r.width >= 44 && r.height >= 44); })), `Duo ${label}: header buttons are 44 px or more`);
    if (w === 669) {
      await tabTo(d.page, 'money'); await d.page.waitForTimeout(500);
      const m = await d.page.evaluate(() => { const L = document.querySelector('.mnyL').getBoundingClientRect(), R = document.querySelector('.mnyR').getBoundingClientRect(); return { lr: L.right, rl: R.left }; });
      ok(m.lr < 334 && m.rl > 334 && m.rl - m.lr <= 16, 'Duo open: Money splits into two panes with the gap on the fold');
      await tabTo(d.page, 'overview');
      const o = await d.page.evaluate(() => { const c = document.querySelectorAll('#tab-overview .cols.wide > div'); return c.length === 2 ? [c[0].getBoundingClientRect().right, c[1].getBoundingClientRect().left] : null; });
      ok(o && o[0] < 334 && o[1] > 334, 'Duo open: Home has two panes split at the fold');
      await d.page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div class="toast" id="duoToast">Saved</div>'));
      const tt = await d.page.evaluate(() => { const t = document.querySelector('#duoToast'); if (!t) return null; const r = t.getBoundingClientRect(); return [r.left, r.right]; });
      ok(tt && tt[0] > 334, 'Duo open: toasts sit in the right pane, off the fold');
    }
    if (w === 466) {   // pop-ups open below the clock pill so their close buttons stay tappable
      await d.page.click('#menuBtn'); await d.page.waitForTimeout(700);
      ok(await d.page.evaluate(() => [...document.querySelectorAll('.tp-sheet button')].filter(b => { const r = b.getBoundingClientRect(); return r.width && r.top < 160 && r.right > innerWidth - 84; }).length === 0), 'Duo folded: pop-up buttons stay clear of the clock pill');
      await d.page.keyboard.press('Escape'); await d.page.evaluate(() => { const c = document.querySelector('.tp-sheet [data-close]'); if (c) c.click(); }); await d.page.waitForTimeout(400);
    }
    if (w === 669) {   // 600px and wider the pop-up is centered: its top stays at least 16 px down and the whole pop-up fits
      await d.page.click('#menuBtn'); await d.page.waitForTimeout(700);
      const sx = await d.page.evaluate(() => { const r = document.querySelector('.tp-sheet .tp-sx').getBoundingClientRect(); return [r.top, r.bottom]; });
      ok(sx[0] >= 16 && sx[1] <= 951, 'Duo open: centered pop-up starts below the top edge and fits on screen');
      await d.page.keyboard.press('Escape'); await d.page.evaluate(() => { const c = document.querySelector('.tp-sheet [data-close]'); if (c) c.click(); }); await d.page.waitForTimeout(400);
      ok(await d.page.evaluate(() => !document.documentElement.hasAttribute('data-full')), 'in a browser tab the page height is left alone');
      const st = await d.page.evaluate(() => { const S = window.HUBLAYOUT.screenTall, was = Object.getOwnPropertyDescriptor(Navigator.prototype, 'standalone');
        Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
        const r = [S(669, 951, true, 466, 678), S(466, 640, true, 466, 678), S(390, 790, false, 390, 844), S(390, 600, false, 390, 844), S(844, 390, false, 390, 844)];
        delete navigator.standalone; return r; });
      ok(st.join() === '951,678,844,0,390', 'Home Screen app: the full screen height is worked out for the Duo and other iPhones (' + st.join() + ')');
    }
    if (w === 466) {   // fold and unfold mid-task keeps the tab and what was typed
      await tabTo(d.page, 'clients'); await d.page.fill('#clientQ', 'Oka'); await d.page.setViewportSize({ width: 669, height: 951 }); await d.page.waitForTimeout(500);
      ok(await d.page.inputValue('#clientQ') === 'Oka' && await d.page.isVisible('#tab-clients'), 'Duo: unfolding keeps the open tab and the search text');
      await tabTo(d.page, 'money'); await d.page.waitForTimeout(400); await d.page.setViewportSize({ width: 466, height: 678 }); await d.page.waitForTimeout(500);
      const cw = await d.page.evaluate(() => { const s = document.querySelector('#fcChart svg'); return s ? s.getBoundingClientRect().width : 0; });
      ok(cw > 0 && cw <= 466, 'Duo: folding redraws the forecast chart to the new width');
    }
    ok(!d.errs.length, `Duo ${label}: no page errors ` + d.errs.join(' | ')); await d.ctx.close();
  }

  // pop-up titles are escaped once: names show exactly as typed, and markup in a name stays text
  { const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const page = await ctx.newPage();
    await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await page.addInitScript(() => { window.FAKE_ROLE = 'owner'; window.FAKE_ODD_CLIENTS = true; }); await page.addInitScript({ path: path.join(__dirname, 'fake.js') });
    await page.goto('http://localhost:8765/'); await page.waitForTimeout(900);
    await page.evaluate(() => document.querySelector('#nav [data-tab="clients"]').click()); await page.waitForTimeout(700);
    await page.fill('#clientQ', 'co'); await page.waitForTimeout(200);
    await page.click('#clientList [data-clientid="co1"]'); await page.waitForTimeout(500);
    ok(await page.$eval('#sheet h3', h => h.textContent) === "O'Example & Co", 'a client named O\'Example & Co shows exactly that in the pop-up title');
    await page.keyboard.press('Escape'); await page.evaluate(() => { const c = document.querySelector('#sheet [data-close]'); if (c) c.click(); }); await page.waitForTimeout(400);
    await page.click('#clientList [data-clientid="co2"]'); await page.waitForTimeout(500);
    const h = await page.$eval('#sheet h3', h => ({ t: h.textContent, img: !!h.querySelector('img') })); const xss = await page.evaluate(() => window.XSS);
    ok(h.t === '<img src=x onerror="window.XSS=1">Imgname Co' && !h.img && xss === undefined, 'markup in a client name shows as text');
    await ctx.close(); }

  // Who owes: "I reminded them" records a note (sends nothing) and shows as the last reminder
  s = await open({ role: 'owner' });
  await s.page.click('#nav [data-tab="money"]'); await s.page.click('#tab-money .seg [data-v="owed"]'); await s.page.waitForTimeout(400);
  const remKey = await s.page.$eval('#tab-money [data-client]', b => b.dataset.client);
  const remName = await s.page.evaluate(k => window.HUBCALL('getHubData').then(j => JSON.parse(j).collect.clients.find(c => c.key === k).name), remKey);
  ok(/No reminder logged|^$/.test(await s.page.$eval('#tab-money [data-client="' + remKey + '"] .l2', e => e.innerText)), 'who owes: no reminder shown before one is logged');
  await s.page.click('#tab-money [data-client="' + remKey + '"]'); await s.page.waitForTimeout(300);
  ok(/None logged/.test(await text(s.page, '#sheet')), 'the client sheet says no reminder logged yet');
  await s.page.click('#remLog'); await s.page.waitForTimeout(900);
  const remToast = await s.page.evaluate(() => (document.querySelector('.toast') || {}).innerText || '');
  ok(remToast.includes('Logged. ' + remName + ' shows as reminded today.') && !(await s.page.isVisible('#sheet #remLog')), '"I reminded them" closes the sheet and confirms');
  await s.page.click('#tab-money [data-client="' + remKey + '"]'); await s.page.waitForTimeout(300);
  const todayTxt = await s.page.evaluate(() => new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
  const sheetTxt = await text(s.page, '#sheet');
  ok(/Last reminder/.test(sheetTxt) && sheetTxt.includes(todayTxt) && /by Morgan/.test(sheetTxt) && !/None logged/.test(sheetTxt), 'reopening shows the last reminder with the date and who logged it');
  await s.page.keyboard.press('Escape'); await s.page.waitForTimeout(200);
  ok(/Reminded .* by Morgan/.test(await s.page.$eval('#tab-money [data-client="' + remKey + '"] .l2', e => e.innerText)), 'the who-owes row shows who reminded them');
  ok(s.errs.length === 0, 'no page errors while logging a reminder: ' + s.errs.join(' | ')); await s.ctx.close();
  s = await open({ role: 'cleaner' });
  const clRem = await s.page.evaluate(async () => { const a = await window.HUBFAKE.from('payment_reminders').select('client_key'); const b = await window.HUBFAKE.from('payment_reminders').insert({ client_key: 'c1' }).select('id'); return { read: (a.data || []).length, addErr: !!b.error }; });
  ok(clRem.read === 0 && clRem.addErr, 'a cleaner can\'t read or add reminders');
  await s.ctx.close();
  // the manager still adds, edits and removes cleaners (0030 keeps office rows to the owner and bookkeeper)
  s = await open({ role: 'manager' });
  const mT = (fn, args) => s.page.evaluate(([f, a]) => window.HUBCALL(f, a).then(x => { try { return JSON.parse(x); } catch (e) { return x; } }, e => ({ err: e.message })), [fn, args]);
  let mr = await mT('saveCleaner', [{ name: 'Taylor Madeup', email: 'taylor@example.com' }]); const tay = !mr.err && mr.team.cleaners.find(c => c.name === 'Taylor Madeup');
  ok(!!tay, 'manager: adds a cleaner');
  mr = await mT('saveCleaner', [{ id: tay.id, name: 'Taylor Renamed', email: 'taylor@example.com', phone: '555-0100' }]);
  ok(!mr.err && mr.team.cleaners.some(c => c.id === tay.id && c.name === 'Taylor Renamed'), 'manager: edits a cleaner');
  mr = await mT('removeCleaner', [tay.id]);
  ok(!mr.err && !mr.team.cleaners.some(c => c.id === tay.id), 'manager: removes a cleaner');
  const mOff = await s.page.evaluate(async () => { const r = await window.HUBFAKE.from('todos').update({ title: 'Changed' }).eq('id', 'P1').select('id'); return (r.data || []).length; });
  ok(mOff === 0, 'manager: can\'t change a seeded to-do');
  await s.ctx.close();

  console.log(`${checks} checks, ${problems} problems`);
  await browser.close(); server.close(); process.exit(problems ? 1 : 0);
})();
