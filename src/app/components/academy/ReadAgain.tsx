import React, { useEffect } from 'react';
import { readAgain, useReading } from '@/app/nav/readAgain';
import { AcademySheet } from '@/app/components/academy/AcademySheet';
import { LegalSheet } from '@/app/components/legal/LegalSheet';

/** Once, by AuthenticatedApp: what Back brings back after a notification (readAgain.ts). */
export const ReadAgain: React.FC = () => {
  const reading = useReading();
  useEffect(() => () => readAgain(null), []);
  const close = () => readAgain(null);
  return (
    <>
      <AcademySheet target={reading && 'guide' in reading ? reading.guide : undefined} onClose={close} />
      <LegalSheet doc={reading && 'legal' in reading ? reading.legal : null} onClose={close} />
    </>
  );
};
