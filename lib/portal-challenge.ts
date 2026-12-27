// Included inside serialized DOM scripts. Challenge responses stay inside the employer tab.
export function pendingChallenge(manualFields=false){
 const visible=(e:Element)=>!!e.getClientRects().length;
 const pageText=document.body?.innerText||document.body?.textContent||'';
 if(/we detected unusual activity from your device or network/i.test(pageText))return 'Arbeidsgiverens portal har blokkert Hirlos nettleserøkt. Åpne stillingen direkte hos arbeidsgiveren.';
 const dataDomeFrame=Array.from(document.querySelectorAll<HTMLIFrameElement>('iframe[src]')).some(frame=>{
  if(!visible(frame))return false;
  try{const {hostname}=new URL(frame.src);return hostname==='captcha-delivery.com'||hostname.endsWith('.captcha-delivery.com');}catch{return false;}
 });
 const dataDomePage=!!document.querySelector('script[src^="https://ct.captcha-delivery.com/"]')
  &&/enable (js|javascript).{0,40}(ad blocker|captcha)/i.test(pageText);
 if(dataDomeFrame||dataDomePage)return 'Fullfør sikkerhetskontrollen i portalvinduet, og trykk «Fortsett utfyllingen».';
 const providers=[['iframe[src*="recaptcha"]','[name="g-recaptcha-response"]'],['iframe[src*="hcaptcha"]','[name="h-captcha-response"]'],['iframe[src*="challenges.cloudflare"]','[name="cf-turnstile-response"]']];
 for(const [frames,responses] of providers){if(Array.from(document.querySelectorAll(frames)).some(frame=>visible(frame)&&!(manualFields&&frame.closest('.grecaptcha-badge')&&frame.getAttribute('src')?.includes('size=invisible')))&&!Array.from(document.querySelectorAll(responses)).some(e=>!!(e as HTMLInputElement).value?.trim()))return 'Fullfør sikkerhetskontrollen i vinduet nedenfor, og trykk «Ferdig – fortsett og send».';}
 if(Array.from(document.querySelectorAll('input[autocomplete="one-time-code"]')).some(visible))return 'Fullfør engangskoden i vinduet nedenfor, og trykk «Ferdig – fortsett og send».';
 return null;
}

export function needsEmployerBrowser(message?:string){
 return !!message&&(
  message.startsWith('Arbeidsgiverens portal har blokkert Hirlos nettleserøkt.')
 );
}


// Includes old saved notices; a challenge pauses automation without abandoning its tab.
export function portalVerificationRequired(message?:string){
 return !!message&&!needsEmployerBrowser(message)&&/captcha|sikkerhetskontroll|sikkerhetskontrollen|engangskod/i.test(message);
}
