const cron = require('node-cron');
const appt = require('../services/appointments');

let running = false;
async function tick() {
  if (running) return;
  running = true;
  try {
    const cancelled = await appt.autoCancelUnconfirmed();
    const reminded = await appt.sendReminders();
    const started = await appt.autoStartWaiting();
    if (cancelled || reminded || started) console.log(`[jobs] auto-cancelled=${cancelled} reminders=${reminded} auto-started=${started}`);
  } catch (e) {
    console.error('[jobs] failed:', e.message);
  } finally {
    running = false;
  }
}

function start() {
  cron.schedule('* * * * *', tick); 
  setTimeout(tick, 3000);
  console.log('[jobs] scheduler started (auto-cancel, 24h reminders, auto In Progress)');
}

module.exports = { start, tick };
