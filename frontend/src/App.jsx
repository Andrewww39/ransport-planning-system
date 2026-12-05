import { useCallback, useEffect, useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { AlertCircle, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';

function StatusPage() {
  const { t } = useTranslation();
  const [state, setState] = useState('loading');
  const [dbState, setDbState] = useState('disconnected');

  const checkHealth = useCallback(async () => {
    setState('loading');
    try {
      const res = await axios.get('/api/health');
      if (res.data?.status === 'ok') {
        setState('online');
        setDbState(res.data.database === 'connected' ? 'connected' : 'disconnected');
      } else {
        setState('offline');
        setDbState('disconnected');
      }
    } catch {
      setState('offline');
      setDbState('disconnected');
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  const renderIcon = () => {
    if (state === 'loading') {
      return <Loader2 className="h-5 w-5 animate-spin text-[#475569]" />;
    }
    if (state === 'online') {
      return <CheckCircle2 className="h-5 w-5 text-[#15803D]" />;
    }
    return <AlertCircle className="h-5 w-5 text-[#B91C1C]" />;
  };

  const serverText =
    state === 'loading'
      ? t('statusChecking')
      : state === 'online'
        ? t('statusOnline')
        : t('statusOffline');

  const dbText = dbState === 'connected' ? t('dbConnected') : t('dbDisconnected');

  return (
    <main className="min-h-screen bg-[#F8FAFC] text-[#1E293B] flex items-center justify-center p-6">
      <section className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-lg p-6">
        <div className="mb-6">
          <h1 className="text-xl font-semibold text-[#1E293B]">{t('appTitle')}</h1>
          <p className="text-sm text-[#475569] mt-1">{t('appSubtitle')}</p>
        </div>

        <div className="space-y-3 border-t border-b border-[#E2E8F0] py-4">
          <div className="flex items-center justify-between text-sm">
            <span className="text-[#475569]">{t('serverLabel')}</span>
            <span className="flex items-center gap-2 font-medium text-[#1E293B]">
              {renderIcon()}
              {serverText}
            </span>
          </div>

          <div className="flex items-center justify-between text-sm">
            <span className="text-[#475569]">{t('databaseLabel')}</span>
            <span className="font-medium text-[#1E293B]">
              {state === 'loading' ? t('statusChecking') : dbText}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={checkHealth}
          disabled={state === 'loading'}
          className="mt-5 w-full inline-flex items-center justify-center gap-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2 text-sm font-medium text-[#1E293B] hover:bg-[#F1F5F9] disabled:opacity-60"
        >
          <RefreshCw className="h-4 w-4" />
          {t('refresh')}
        </button>
      </section>
    </main>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="*" element={<StatusPage />} />
    </Routes>
  );
}
