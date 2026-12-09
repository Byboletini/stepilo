'use client';

import {Mail} from 'lucide-react';
import {useI18n} from '../components/i18n';

const supportEmail = 'kushtrimboletini@icloud.com';

export default function AppSupport() {
  const {t} = useI18n();
  return <section className="public-support" aria-labelledby="support-title">
    <h1 id="support-title">{t('Hjelp med Hirlo')}</h1>
    <p>{t('Kontakt oss hvis du trenger hjelp med Hirlo, eller har spørsmål om personvern og opplysningene dine.')}</p>
    <p>{t('Beskriv gjerne hva du prøvde å gjøre, og om du bruker iPhone, Mac, Windows eller nettleseren.')}</p>
    <a className="button primary" href={'mailto:' + supportEmail}>
      <Mail size={18} aria-hidden="true"/>
      {supportEmail}
    </a>
    <p className="small">Miku AS</p>
  </section>;
}
