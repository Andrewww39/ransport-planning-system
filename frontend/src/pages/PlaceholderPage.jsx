import { useTranslation } from 'react-i18next';
import { Wrench } from 'lucide-react';

export default function PlaceholderPage({ titleKey }) {
  const { t } = useTranslation();

  return (
    <section className="bg-white border border-[#E2E8E5] rounded-lg p-8 max-w-2xl">
      <div className="flex items-center gap-3 mb-3">
        <div className="p-2 rounded-md bg-[#F8FAF9] border border-[#E2E8E5] text-[#52605B]">
          <Wrench className="h-5 w-5" />
        </div>
        <h2 className="text-lg font-semibold text-[#0F1412]">{t(titleKey)}</h2>
      </div>
      <p className="text-sm text-[#52605B]">{t('placeholder.inProgress')}</p>
    </section>
  );
}
