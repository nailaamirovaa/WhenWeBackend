
export interface PublicEventView {
  id: string;
  title: string | null;
  activity_type: string;
  starts_at: Date | string;
  time_zone: string;
  location_name: string | null;
  location_address: string | null;
  status: string;
  capacity: number | null;
  counts: { going: number; maybe: number; not_going: number; waiting: number };
  group: { name: string; emoji: string } | null;
}

const ACTIVITY_EMOJI: Record<string, string> = {
  football: '⚽',
  poker: '🃏',
  board_games: '🎲',
  badminton: '🏸',
  gaming: '🎮',
};

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatWhen(startsAt: Date | string, timeZone: string): string {
  const date = startsAt instanceof Date ? startsAt : new Date(startsAt);
  if (Number.isNaN(date.getTime())) return '';

  try {
    return new Intl.DateTimeFormat('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone,
    }).format(date);
  } catch {
    return date.toUTCString();
  }
}

export function renderRsvpPage(event: PublicEventView, shareSlug: string): string {
  const emoji = ACTIVITY_EMOJI[event.activity_type] ?? event.group?.emoji ?? '🎯';
  const title = event.title || event.group?.name || 'Event';
  const when = formatWhen(event.starts_at, event.time_zone);
  const location = event.location_name || '';
  const rawGroupName = event.group?.name || '';
  const groupName = rawGroupName.toLowerCase() === title.toLowerCase() ? '' : rawGroupName;
  const isCancelled = event.status === 'cancelled';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>${esc(title)} · WhenWe</title>
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(when)}${location ? ' · ' + esc(location) : ''}">
<meta name="theme-color" content="#6C4DF6">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Manrope:wght@500;700;800&display=swap" rel="stylesheet">
<style>
  :root {
    --brand: #6C4DF6;
    --brand-pressed: #5A3EE0;
    --brand-soft: #EFEAFF;
    --bg: #F6F5FA;
    --card: #FAF9F5;
    --border: #E8E6F0;
    --text: #17151F;
    --text-2: #6E6A7C;
    --text-3: #A5A1B3;
    --going: #2ECC71;
    --maybe: #FFB020;
    --cant: #FF4D4F;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --brand: #8A70FF;
      --brand-pressed: #7659F6;
      --brand-soft: #2B2440;
      --bg: #121016;
      --card: #211D2C;
      --border: #2E2A3C;
      --text: #F4F2FA;
      --text-2: #A9A4BC;
      --text-3: #7F7994;
      --going: #4ADA8A;
      --maybe: #FFC24D;
      --cant: #FF6B6D;
    }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 20px;
    background: var(--bg);
    color: var(--text);
    font-family: 'Manrope', -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
    font-weight: 500;
    -webkit-font-smoothing: antialiased;
    display: flex;
    justify-content: center;
  }
  .wrap { width: 100%; max-width: 420px; }
  .brand { font-size: 12px; font-weight: 700; letter-spacing: .4px; text-transform: uppercase; color: var(--text-3); margin-bottom: 12px; }
  .card { background: var(--card); border: 1px solid var(--border); border-radius: 20px; padding: 24px; box-shadow: 0 6px 20px rgba(0,0,0,.06); }
  .emoji { font-size: 56px; line-height: 1; }
  h1 { font-size: 26px; font-weight: 800; margin: 12px 0 4px; line-height: 1.2; }
  .meta { font-size: 16px; color: var(--text-2); margin: 2px 0; }
  .group { font-size: 13px; color: var(--text-3); margin-top: 8px; }
  .counts { display: flex; gap: 8px; margin: 20px 0 4px; }
  .pill { flex: 1; text-align: center; background: var(--bg); border: 1px solid var(--border); border-radius: 14px; padding: 10px 4px; }
  .pill b { display: block; font-size: 20px; font-weight: 800; font-variant-numeric: tabular-nums; }
  .pill span { font-size: 11px; color: var(--text-3); text-transform: uppercase; letter-spacing: .4px; }
  label { display: block; font-size: 12px; font-weight: 700; letter-spacing: .4px; text-transform: uppercase; color: var(--text-3); margin: 24px 0 8px; }
  input[type=text] {
    width: 100%; height: 52px; padding: 0 14px; font: inherit; font-size: 16px;
    color: var(--text); background: var(--bg);
    border: 1.5px solid var(--border); border-radius: 14px; outline: none;
  }
  input[type=text]:focus { border-color: var(--brand); }
  .choices { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-top: 12px; }
  .choice {
    height: 48px; border-radius: 999px; border: 1.5px solid var(--border);
    background: var(--card); color: var(--text-2);
    font: inherit; font-size: 15px; font-weight: 700; cursor: pointer;
    transition: transform .12s ease, background .12s ease, color .12s ease;
  }
  .choice:active { transform: scale(.96); }
  .choice[aria-pressed="true"] { color: #fff; border-color: transparent; }
  .choice[data-r="going"][aria-pressed="true"] { background: var(--going); }
  .choice[data-r="maybe"][aria-pressed="true"] { background: var(--maybe); }
  .choice[data-r="not_going"][aria-pressed="true"] { background: var(--cant); }
  .status { margin-top: 16px; min-height: 22px; font-size: 15px; font-weight: 700; text-align: center; }
  .status.err { color: var(--cant); }
  .status.ok { color: var(--going); }
  .cancelled { margin-top: 16px; padding: 12px; border-radius: 14px; background: var(--cant); color: #fff; text-align: center; font-weight: 700; }
  .foot { text-align: center; margin-top: 20px; }
  .foot a { color: var(--brand); font-size: 14px; font-weight: 700; text-decoration: none; }
  [hidden] { display: none !important; }
</style>
</head>
<body data-slug="${esc(shareSlug)}">
<div class="wrap">
  <div class="brand">WhenWe</div>

  <div class="card">
    <div class="emoji">${esc(emoji)}</div>
    <h1>${esc(title)}</h1>
    ${when ? `<p class="meta">${esc(when)}</p>` : ''}
    ${location ? `<p class="meta">${esc(location)}</p>` : ''}
    ${groupName ? `<p class="group">with ${esc(groupName)}</p>` : ''}

    ${isCancelled ? '<div class="cancelled">This event was cancelled</div>' : ''}

    <div class="counts">
      <div class="pill"><b id="c-going">${event.counts.going}</b><span>Going</span></div>
      <div class="pill"><b id="c-maybe">${event.counts.maybe}</b><span>Maybe</span></div>
      <div class="pill"><b id="c-cant">${event.counts.not_going}</b><span>Can't</span></div>
    </div>

    <div id="form" ${isCancelled ? 'hidden' : ''}>
      <label for="name">Your name</label>
      <input type="text" id="name" autocomplete="name" placeholder="e.g. Emin" maxlength="80">

      <div class="choices">
        <button class="choice" data-r="going" aria-pressed="false" type="button">Going</button>
        <button class="choice" data-r="maybe" aria-pressed="false" type="button">Maybe</button>
        <button class="choice" data-r="not_going" aria-pressed="false" type="button">Can't</button>
      </div>
    </div>

    <div class="status" id="status" role="status" aria-live="polite"></div>
  </div>

  <div class="foot"><a href="#" id="get-app">Get the app</a></div>
</div>

<script src="/w/rsvp.js" defer></script>
</body>
</html>`;
}

export const RSVP_PAGE_SCRIPT = String.raw`(function () {
  var SLUG = document.body.getAttribute('data-slug') || '';
  var nameEl = document.getElementById('name');
  var statusEl = document.getElementById('status');
  var buttons = Array.prototype.slice.call(document.querySelectorAll('.choice'));

  try {
    var saved = localStorage.getItem('whenwe_name');
    if (saved) nameEl.value = saved;
  } catch (e) {}

  function setStatus(msg, kind) {
    statusEl.textContent = msg;
    statusEl.className = 'status' + (kind ? ' ' + kind : '');
  }

  function busy(state) {
    buttons.forEach(function (b) { b.disabled = state; });
  }

  function send(response, btn) {
    var name = (nameEl.value || '').trim();
    if (!name) {
      setStatus('Enter your name first', 'err');
      nameEl.focus();
      return;
    }

    try { localStorage.setItem('whenwe_name', name); } catch (e) {}

    busy(true);
    setStatus('Saving…');

    fetch('/api/v1/public/events/' + encodeURIComponent(SLUG) + '/rsvp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ name: name, response: response })
    })
      .then(function (r) {
        return r.json().then(function (body) {
          if (!r.ok) throw new Error((body.error && body.error.message) || 'Could not save');
          return body;
        });
      })
      .then(function (body) {
        if (body.counts) {
          document.getElementById('c-going').textContent = body.counts.going;
          document.getElementById('c-maybe').textContent = body.counts.maybe;
          document.getElementById('c-cant').textContent = body.counts.not_going;
        }
        buttons.forEach(function (b) {
          b.setAttribute('aria-pressed', String(b === btn));
        });
        setStatus("You're in the list — change it any time", 'ok');
      })
      .catch(function (err) {
        setStatus(err.message || 'Could not save. Try again.', 'err');
      })
      .then(function () { busy(false); });
  }

  buttons.forEach(function (btn) {
    btn.addEventListener('click', function () { send(btn.getAttribute('data-r'), btn); });
  });

  document.getElementById('get-app').addEventListener('click', function (e) {
    e.preventDefault();
    fetch('/api/v1/public/events/' + encodeURIComponent(SLUG) + '/install-intent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ source: 'web_rsvp' })
    }).catch(function () {});
    setStatus('Coming soon to the App Store', '');
  });
})();`;
