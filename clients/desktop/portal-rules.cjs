// Pure rules for the desktop portal window, kept separate so they can be tested
// without Electron. Hirlo fills the employer's form; the candidate presses send.

const MAX_SCRIPT = 12 * 1024 * 1024;

function validPacket(value) {
  if (!value || typeof value !== 'object') return null;
  const {jobId, title, company, url, origin, script} = value;
  if (typeof jobId !== 'string' || !jobId || jobId.length > 250) return null;
  if (typeof script !== 'string' || !script || script.length > MAX_SCRIPT) return null;
  let target;
  try { target = new URL(url); } catch { return null; }
  if (target.protocol !== 'https:' || target.username || target.password || target.port) return null;
  if (origin !== target.origin) return null;
  return {
    jobId,
    title: typeof title === 'string' ? title.slice(0, 200) : '',
    company: typeof company === 'string' ? company.slice(0, 200) : '',
    url: target.href,
    origin: target.origin,
    script
  };
}

// Only https pages may load in the portal window; everything else is refused.
function allowedNavigation(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

// Confirmation pages across the languages Hirlo supports. The match is a hint
// that lets Hirlo register "sent by you" with the page text as evidence.
const receiptPattern = new RegExp([
  'thank(s| you) for (your )?(application|applying|submitting)',
  '(your )?application (has been|was) (successfully )?(received|submitted|sent)',
  'we have received your application',
  'application submitted',
  'takk for (din |søknaden|at du)',
  'søknaden (din )?er (sendt|mottatt|registrert)',
  'tack för din ansökan',
  'din ansökan (är|har) (skickad|mottagen|tagits emot)',
  'vielen dank für (ihre|deine) bewerbung',
  '(ihre|deine) bewerbung (wurde|ist) (erfolgreich )?(eingegangen|versendet|übermittelt)',
  'merci (pour|de) votre candidature',
  'votre candidature a (bien )?été (envoyée|reçue|transmise)',
  'gracias por (tu|su) (candidatura|solicitud|postulación)',
  '(tu|su) (candidatura|solicitud) (ha sido|se ha) (enviada|recibida|enviado)',
  'faleminderit për aplikimin'
].join('|'), 'i');

function receiptEvidence(text) {
  if (typeof text !== 'string') return null;
  const flat = text.replace(/\s+/g, ' ').trim();
  const match = receiptPattern.exec(flat);
  if (!match) return null;
  const start = Math.max(0, match.index - 120);
  return flat.slice(start, match.index + match[0].length + 200).trim();
}

module.exports = {validPacket, allowedNavigation, receiptEvidence};
