import React, { useState } from 'react';
import { LegalSheet, legalUrl, type LegalDoc } from '@/app/components/legal/LegalSheet';
import { useT } from '@/lib/i18n';

/**
 * "By continuing you accept the Terms and Privacy Policy", under every way to
 * make an account: email, Apple and Google (App Store guideline 1.2).
 */
export const AcceptTerms: React.FC = () => {
  const t = useT();
  const [doc, setDoc] = useState<LegalDoc | null>(null);
  return (
    <div className="bw-body-sm text-muted-foreground">
      {/* The two links sit inside the sentence: split it around their placeholders. */}
      {t('By continuing you accept the {terms} and {privacy}.').split(/(\{terms\}|\{privacy\})/).map((part, i) =>
        part === '{terms}' ? (
          <a key={i} href={legalUrl('terms')} onClick={(e) => { e.preventDefault(); setDoc('terms'); }} className="text-foreground underline underline-offset-4">{t('Terms')}</a>
        ) : part === '{privacy}' ? (
          <a key={i} href={legalUrl('privacy')} onClick={(e) => { e.preventDefault(); setDoc('privacy'); }} className="text-foreground underline underline-offset-4">{t('Privacy Policy')}</a>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        ),
      )}
      <LegalSheet doc={doc} onClose={() => setDoc(null)} />
    </div>
  );
};
