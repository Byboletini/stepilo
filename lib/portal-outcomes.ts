export function portalReason(message: string): keyof typeof portalReasonLabels {
  if (/engangskod|one.time (code|password)|\b2fa\b/i.test(message)) return 'one_time_code';
  if (/captcha|sikkerhetskontroll|security (check|challenge)|human verification/i.test(message)) return 'verification';
  if (/innlogging|logg inn|sign in|log in|login required/i.test(message)) return 'login';
  if (/allerede (sendt|en innsending)|tidligere innsending|duplicate/i.test(message)) return 'duplicate';
  if (/støttes ikke|unsupported/i.test(message)) return 'unsupported';
  if (/utløpt|expired|frist.*gått ut/i.test(message)) return 'expired';
  if (/dagsgrens|forespørselsgrens|rate limit|too many requests/i.test(message)) return 'limit';
  if (/samtykke|personvern|consent|privacy notice|vilkår/i.test(message)) return 'consent';
  if (/manglende|mangler|ukjente svar|nye svar|required fields|missing fields/i.test(message)) return 'details';
  if (/økt.*(avbrutt|stengt)|sesjon|session|forbindelse/i.test(message)) return 'session';
  return 'other';
}

export const portalReasonLabels = {
  one_time_code: 'Engangskode',
  verification: 'Sikkerhetskontroll',
  login: 'Innlogging',
  duplicate: 'Tidligere innsending',
  unsupported: 'Portalen støttes foreløpig ikke for innsending',
  expired: 'Utløpt',
  limit: 'Grense for forsøk',
  consent: 'Samtykke eller vilkår',
  details: 'Manglende svar eller felter',
  session: 'Avbrutt eller utilgjengelig økt',
  other: 'Annen eller uregistrert årsak',
} as const;
