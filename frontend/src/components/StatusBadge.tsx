import type { BuildingStatus, Language } from '../types';
import { TRANSLATIONS } from '../i18n';

interface Props {
  status: BuildingStatus;
  lang: Language;
}

const STATUS_STYLE: Record<BuildingStatus, { border: string; dot: string; labelKey: string }> = {
  matched: {
    border: 'border-[#2F8F83]/60 text-[#2F8F83]',
    dot: 'bg-[#2F8F83]',
    labelKey: 'statusMatched',
  },
  under_assessed: {
    border: 'border-[#E8A317]/60 text-[#D9910B] dark:text-[#F5B731]',
    dot: 'bg-[#E8A317]',
    labelKey: 'statusUnderAssessed',
  },
  not_in_register: {
    border: 'border-[#C8283D]/60 text-[#C8283D] dark:text-[#FF5A6E]',
    dot: 'bg-[#C8283D]',
    labelKey: 'statusNotInRegister',
  },
};

export function StatusBadge({ status, lang }: Props) {
  const s = STATUS_STYLE[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono-label whitespace-nowrap ${s.border}`}
      style={{ fontSize: '0.68rem', background: 'var(--ed-bg)' }}
    >
      <span className={`h-2 w-2 rounded-full ${s.dot}`} aria-hidden="true" />
      <span>{TRANSLATIONS[lang][s.labelKey]}</span>
    </span>
  );
}
