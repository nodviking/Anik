// Pratap's picture from web/src/assets/pratap.png. When the file is missing the build still works and a plain circle
// with "P" is shown instead (logged once).
import { useState } from 'react';
import { t, useLang } from '../i18n';

const found = import.meta.glob('../assets/pratap.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const SRC = Object.values(found)[0] as string | undefined;
if (!SRC) console.info('Pratap picture not found at web/src/assets/pratap.png; showing the letter P.');

export function PratapAvatar({ size = 40, className = '' }: { size?: number; className?: string }) {
  useLang();
  const [bad, setBad] = useState(false);
  return (
    <span className={`pr-av ${className}`} style={{ width: size, height: size }}>
      {SRC && !bad ? <img src={SRC} alt={t('pr.name')} onError={() => setBad(true)} /> : <span className="pr-av-p" role="img" aria-label={t('pr.name')}>P</span>}
    </span>
  );
}
