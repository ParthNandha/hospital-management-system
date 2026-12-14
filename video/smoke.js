const { chromium } = require('playwright');
const PANELS = [
  ['http://localhost:3001', 'superadmin@hms.local', 'SuperAdmin@123'],
  ['http://localhost:3002', 'admin@citycare.local', 'Admin@123'],
  ['http://localhost:3003', 'amit@citycare.local', 'Doctor@123'],
  ['http://localhost:3004', 'reception@citycare.local', 'Staff@123'],
  ['http://localhost:3004', 'pharmacy@citycare.local', 'Staff@123'],
  ['http://localhost:3004', 'lab@citycare.local', 'Staff@123'],
  ['http://localhost:3004', 'nurse@citycare.local', 'Staff@123'],
];
const PATIENT_PAGES = ['/', '/hospitals', '/doctors', '/departments', '/hospitals/1', '/doctors/1', '/book', '/dashboard', '/appointments', '/appointments?tab=past', '/bills', '/prescriptions', '/lab-reports', '/history', '/profile', '/settings'];
(async () => {
  const b = await chromium.launch();
  let problems = 0; let pages = 0;
  async function visit(ctx, url, who) {
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
    await p.goto(url, { waitUntil: 'networkidle' }).catch((e) => errs.push('nav ' + e.message.slice(0, 100)));
    await p.waitForTimeout(800);
    const blank = (await p.locator('body').innerText().catch(() => '')).trim().length < 20;
    pages++;
    if (errs.length || blank) { problems++; console.log(`✗ ${who} ${url}`, blank ? '[BLANK]' : '', errs.join(' || ')); }
    await p.close();
  }
  for (const [base, email, pw] of PANELS) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const p = await ctx.newPage();
    await p.goto(base + '/login');
    await p.getByLabel('Email', { exact: true }).fill(email);
    await p.getByLabel('Password', { exact: true }).fill(pw);
    await p.getByRole('button', { name: 'Sign in', exact: true }).click();
    await p.waitForURL((u) => !u.pathname.startsWith('/login'));
    await p.waitForLoadState('networkidle');
    const hrefs = await p.locator('.ant-menu a[href]').evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute('href')))]);
    await p.close();
    for (const h of hrefs) await visit(ctx, base + h, email);
    await ctx.close();
  }
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.goto('http://localhost:3000/login');
  await p.getByLabel('Email', { exact: true }).fill('patient@demo.local');
  await p.getByLabel('Password', { exact: true }).fill('Patient@123');
  await p.getByRole('button', { name: 'Sign in', exact: true }).click();
  await p.waitForURL((u) => !u.pathname.startsWith('/login'));
  await p.close();
  for (const h of PATIENT_PAGES) await visit(ctx, 'http://localhost:3000' + h, 'patient');
  console.log(`${pages} pages checked, ${problems} with problems`);
  await b.close();
})();
