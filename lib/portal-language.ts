// Used in the browser for applicant fields and explicitly labelled actions.
export function portalLanguage(){
 const applicantField=(field:HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement)=>{
  const type=field instanceof HTMLInputElement?field.type:field instanceof HTMLTextAreaElement?'textarea':'select';
  const normalize=(s?:string)=>(s||'').toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^a-z0-9]/g,'');
  const ids=[field.name,field.id,field.autocomplete].map(normalize);
  const labels=[field.getAttribute('aria-label')||'',...Array.from(field.labels||[]).map(e=>e.textContent||'')].map(normalize).filter(Boolean);
  const aliases=(...values:string[])=>values.some(v=>(labels.length?labels:ids).includes(v));
  if(type==='file')return aliases('cv','resumecv','resume','lebenslauf','curriculumvitae')?'cv':undefined;
  if(type==='textarea')return aliases('coverletter','soknadsbrev','motivasjonsbrev','personligtbrev','anschreiben','lettredemotivation')?'letter':undefined;
  if(!['text','email','tel'].includes(type))return;
  if(aliases('email','emailaddress','epost','epostadresse','courriel','correoelectronico'))return 'email';
  if(aliases('phone','phonenumber','telephone','telefon','telefonnummer','mobile','mobilnummer'))return 'phone';
  if(aliases('firstname','givenname','fornavn','vorname','fornamn','prenom','voornaam','nombredepila'))return 'firstName';
  if(aliases('lastname','familyname','surname','etternavn','efternamn','nachname','apellido','achternaam'))return 'lastName';
  if(aliases('name','fullname','navn','fulltnavn','nomcomplet','nombrecompleto','volledigenaam'))return 'name';
 };
 const samePosting=(pathname:string,postingPath:string)=>{
  const normalized=pathname.toLowerCase().replace(/\/$/,'');
  return [postingPath,postingPath+'/apply',postingPath+'/application'].includes(normalized);
 };
 const matchesJob=(title:string,company:string,postingPath?:string)=>{
  const normalize=(text:string)=>text.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ');
  const text=normalize(document.body?.textContent||'');
  if(!postingPath)return text.includes(normalize(title))&&text.includes(normalize(company));
  return samePosting(location.pathname,postingPath)&&Array.from(document.querySelectorAll('h1,h2')).some(e=>!!e.getClientRects().length&&normalize(e.textContent||'')===normalize(title));
 };
 return {
  applicantField,
  samePosting,
  matchesJob,
  fieldVisible:(element:Pick<Element,'getClientRects'>)=>!!element.getClientRects().length||(element instanceof HTMLInputElement&&element.type==='file'&&Array.from(element.labels||[]).some(label=>!!label.getClientRects().length)),
  email:/e.?mail|correo electrónico|courriel|endereço de e-mail|邮箱|メールアドレス|이메일|البريد الإلكتروني/i,
  phone:/phone|telefon|mobile|mobil|téléphone|teléfono|telefone|手机号|電話番号|전화번호|رقم الهاتف/i,
  firstName:/first.?name|given.?name|fornavn|vorname|förnamn|prénom|nombre de pila|nome próprio|voornaam|imię|\bимя\b/i,
  lastName:/surname|last.?name|family.?name|etternavn|efternamn|efternavn|nachname|nom de famille|\bapellido[s]?\b|sobrenome|apelido|achternaam|nazwisko|фамилия/i,
  completeName:/full.?name|fullname|fullt navn|vor- und nachname|nombre completo|nome completo|volledige naam|imię i nazwisko|полное имя|氏名|姓名|성명|الاسم الكامل/i,
  fullName:/full.?name|fullname|\bname\b|\bnavn\b|\bnamn\b|vor- und nachname|nombre completo|\bnombre\b|nome completo|\bnome\b|\bnom\b|volledige naam|imię i nazwisko|полное имя|氏名|姓名|성명|الاسم الكامل/i,
  cv:/\bcv\b|r[eé]sum[eé]|curr[ií]cul(?:um|o)|lebenslauf|życiorys|резюме|履歴書|简历|簡歷|이력서/i,
  letter:/cover|letter|søknad|soknad|motivasjon|motivation|personligt brev|anschreiben|lettre de motivation|carta de presentación|carta de apresentação|sollicitatiebrief|list motywacyjny|志望動機|求职信|자기소개서/i,
  guest:/^(continue|apply|proceed)( as( a)?)? guest$|^(fortsett|søk) som gjest$|^als gast (fortfahren|bewerben)$|^continuer (en tant que|comme) invité$|^continuar como (invitado|convidado)$/i,
  apply:/^(apply( now| for this (job|position))?|søk( på stillingen)?|søk nå|sök (nu|tjänsten)|ansøg( nu)?|jetzt bewerben|postuler( maintenant)?|postularme|postular ahora|candidatar-se|solliciteer( nu)?|aplikuj( teraz)?|応募する|立即申请|지원하기)$/i,
  submit:/^(submit( application)?|send( application| søknad)?|søk|send ansøgning|skicka ansökan|apply( now)?|bewerbung (senden|absenden)|absenden|envoyer( ma candidature)?|enviar (solicitud|candidatura)|verstuur sollicitatie|wyślij aplikację|応募を送信|提交申请|지원서 제출)$/i,
  receipt:/application (has been |was )?(successfully )?(submitted|received)|thank you for (your application|applying)|søknaden (er |ble )?(sendt|mottatt)|takk for (din )?søknad|ansökan har (skickats|tagits emot)|tack för din ansökan|ansøgning er (sendt|modtaget)|bewerbung (erfolgreich|erhalten|eingegangen)|merci.*candidature|candidature.*(envoyée|reçue)|solicitud (enviada|recibida)|candidatura (enviada|recebida)|sollicitatie (verzonden|ontvangen)|aplikacja (wysłana|została wysłana)|応募を受け付け|申请已提交|지원서가 제출되었습니다/i
 };
}
