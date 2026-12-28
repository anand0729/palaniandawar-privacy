// Question box: sends the user's message and email to the developer only when Submit is clicked.
const FEEDBACK_URL = 'https://script.google.com/macros/s/AKfycbwPdTUqXQ1YJbil-RQEhyJ7VBKT9X9d7Uo94sW4yIB1dqRG442R353QJfMvES0GokTCSQ/exec'; // Apps Script web app link, ends with /exec
(() => {
  const el = (id) => document.getElementById(id);
  const form = el('ask');
  const btn = el('askBtn');
  const status = el('askStatus');
  const say = (text, bad = false) => {
    status.textContent = text;
    status.className = bad ? 'ask-status bad' : 'ask-status';
  };

  btn.addEventListener('click', () => {
    form.hidden = !form.hidden;
    btn.setAttribute('aria-expanded', String(!form.hidden));
    if (form.hidden) return;
    say('');
    el(el('askEmail').value ? 'askText' : 'askEmail').focus();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = el('askEmail').value.trim();
    const message = el('askText').value.trim();
    if (!/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(email)) return say("Please enter a valid email.", true);
    if (!message) return say("Please type your question.", true);
    el('askSend').disabled = true;
    say("Sending…");
    try {
      if (!FEEDBACK_URL) throw new Error('FEEDBACK_URL is not set');
      // Plain text body: Apps Script does not answer CORS preflight requests.
      const res = await fetch(FEEDBACK_URL, {
        method: 'POST',
        keepalive: true,
        credentials: 'omit',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ app: 'My IP', version: chrome.runtime.getManifest().version, email, message }),
      });
      if (!(await res.json()).ok) throw new Error('not sent');
      el('askText').value = '';
      say("Sent. Thank you!");
    } catch (_) {
      say("Could not send. Please try again later.", true);
    } finally {
      el('askSend').disabled = false;
    }
  });
})();
