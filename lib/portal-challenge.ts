// Included inside serialized DOM scripts. Challenge responses stay inside the employer tab.
export function pendingChallenge(){
 const visible=(e:Element)=>!!e.getClientRects().length;
 const providers=[['iframe[src*="recaptcha"]','[name="g-recaptcha-response"]'],['iframe[src*="hcaptcha"]','[name="h-captcha-response"]'],['iframe[src*="challenges.cloudflare"]','[name="cf-turnstile-response"]']];
 for(const [frames,responses] of providers){if(Array.from(document.querySelectorAll(frames)).some(visible)&&!Array.from(document.querySelectorAll(responses)).some(e=>!!(e as HTMLInputElement).value?.trim()))return 'Fullfør sikkerhetskontrollen i vinduet nedenfor, og trykk «Ferdig – fortsett og send».';}
 if(Array.from(document.querySelectorAll('input[autocomplete="one-time-code"]')).some(visible))return 'Fullfør engangskoden i vinduet nedenfor, og trykk «Ferdig – fortsett og send».';
 return null;
}
