// The live Kerala clock: HH:MM:SS in IST, ticking on the second. It runs on
// its own timer (one write a second), not the frame loop, so it keeps time
// while the scene sleeps.

const fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export function startClock(el: HTMLTimeElement) {
  let timer = 0;
  const tick = () => {
    const now = new Date();
    el.textContent = fmt.format(now);
    el.dateTime = now.toISOString();
    window.clearTimeout(timer);
    timer = window.setTimeout(tick, 1000 - (now.getTime() % 1000) + 8);
  };
  tick();
  // A hidden tab throttles timers; snap back to the right second on return.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) tick();
  });
}
