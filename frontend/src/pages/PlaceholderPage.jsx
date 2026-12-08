import { useTranslation } from 'react-i18next';
import { Wrench } from 'lucide-react';

export default function PlaceholderPage({ titleKey }) {
  const { t } = useTranslation();

  return (
    <section className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-8 max-w-2xl">
      <div className="flex items-center gap-3 mb-3">
        <div className="p-2 rounded-md bg-[#F4F7F6] dark:bg-[#0E1412] border border-[#D1D9D6] dark:border-[#23302C] text-[#52605B] dark:text-[#94A39E]">
          <Wrench className="h-5 w-5" />
        </div>
        <h2 className="text-lg font-semibold text-[#0F1412] dark:text-[#F1F5F3]">{t(titleKey)}</h2>
      </div>
      <p className="text-sm text-[#52605B] dark:text-[#94A39E]">{t('placeholder.inProgress')}</p>
    </section>
  );
}
