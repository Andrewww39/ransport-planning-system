import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  PackageCheck,
  Plus,
  Save,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import api, { extractApiError } from '../api/client';

export default function AdminSettingsPage() {
  const { t } = useTranslation();
  const [settings, setSettings] = useState({
    fuel_price_per_liter: '',
    driver_hourly_rate: '',
    min_profit_margin_pct: '',
    depot_address: '',
    depot_lat: '',
    depot_lon: '',
  });
  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);

  const [newRule, setNewRule] = useState({
    category_a: '',
    category_b: '',
    is_compatible: 'false',
  });
  const [addingRule, setAddingRule] = useState(false);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [settingsRes, rulesRes] = await Promise.all([
        api.get('/analytics/settings'),
        api.get('/orders/compatibility'),
      ]);
      const s = settingsRes.data;
      setSettings({
        fuel_price_per_liter: String(s.fuel_price_per_liter),
        driver_hourly_rate: String(s.driver_hourly_rate),
        min_profit_margin_pct: String(s.min_profit_margin_pct),
        depot_address: s.depot_address,
        depot_lat: String(s.depot_lat),
        depot_lon: String(s.depot_lon),
      });
      setRules(Array.isArray(rulesRes.data) ? rulesRes.data : []);
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setError('');
    setSettingsSaved(false);
    setSavingSettings(true);
    try {
      await api.patch('/analytics/settings', {
        fuel_price_per_liter: Number(settings.fuel_price_per_liter),
        driver_hourly_rate: Number(settings.driver_hourly_rate),
        min_profit_margin_pct: Number(settings.min_profit_margin_pct),
        depot_address: settings.depot_address.trim(),
        depot_lat: Number(settings.depot_lat),
        depot_lon: Number(settings.depot_lon),
      });
      setSettingsSaved(true);
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAddRule = async (e) => {
    e.preventDefault();
    setError('');
    setAddingRule(true);
    try {
      const res = await api.post('/orders/compatibility', {
        category_a: newRule.category_a,
        category_b: newRule.category_b,
        is_compatible: newRule.is_compatible === 'true',
      });
      setRules((prev) => [...prev, res.data]);
      setNewRule({ category_a: '', category_b: '', is_compatible: 'false' });
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setAddingRule(false);
    }
  };

  const handleDeleteRule = async (ruleId) => {
    setError('');
    try {
      await api.delete(`/orders/compatibility/${ruleId}`);
      setRules((prev) => prev.filter((r) => r.id !== ruleId));
    } catch (err) {
      setError(extractApiError(err, t));
    }
  };

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-[#52605B] dark:text-[#94A39E]">
        <Loader2 className="h-5 w-5 animate-spin inline-block mr-2" />
        {t('app.loading')}
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      {error && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-[#FECACA] dark:border-[#EF4444]/40 bg-[#FEF2F2] dark:bg-[#EF4444]/10 px-4 py-3 text-sm text-[#DC2626] dark:text-[#EF4444]">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError('')} className="p-0.5">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <section className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-6">
        <div className="flex items-center gap-2 mb-4 pb-3 border-b border-[#D1D9D6] dark:border-[#23302C]">
          <Sliders className="h-4 w-4 text-[#52605B] dark:text-[#94A39E]" />
          <h2 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
            {t('adminSettings.systemSection')}
          </h2>
        </div>

        {settingsSaved && (
          <div className="mb-4 flex items-center gap-2 rounded-md border border-[#D1D9D6] dark:border-[#10B981]/40 bg-[#F4F7F6] dark:bg-[#10B981]/10 px-3 py-2.5 text-sm text-[#0F1412] dark:text-[#F1F5F3]">
            <CheckCircle2 className="h-4 w-4 text-[#065F46] dark:text-[#10B981]" />
            <span>{t('adminSettings.savedNotice')}</span>
          </div>
        )}

        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                {t('adminSettings.fuelPrice')}
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={settings.fuel_price_per_liter}
                onChange={(e) =>
                  setSettings((p) => ({ ...p, fuel_price_per_liter: e.target.value }))
                }
                className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                {t('adminSettings.driverRate')}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={settings.driver_hourly_rate}
                onChange={(e) =>
                  setSettings((p) => ({ ...p, driver_hourly_rate: e.target.value }))
                }
                className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                {t('adminSettings.minMargin')}
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="100"
                required
                value={settings.min_profit_margin_pct}
                onChange={(e) =>
                  setSettings((p) => ({ ...p, min_profit_margin_pct: e.target.value }))
                }
                className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                {t('adminSettings.depotAddress')}
              </label>
              <input
                type="text"
                required
                value={settings.depot_address}
                onChange={(e) => setSettings((p) => ({ ...p, depot_address: e.target.value }))}
                className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                {t('adminSettings.depotLat')}
              </label>
              <input
                type="number"
                step="0.0001"
                min="-90"
                max="90"
                required
                value={settings.depot_lat}
                onChange={(e) => setSettings((p) => ({ ...p, depot_lat: e.target.value }))}
                className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                {t('adminSettings.depotLon')}
              </label>
              <input
                type="number"
                step="0.0001"
                min="-180"
                max="180"
                required
                value={settings.depot_lon}
                onChange={(e) => setSettings((p) => ({ ...p, depot_lon: e.target.value }))}
                className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex items-center gap-2 rounded-md bg-[#065F46] dark:bg-[#059669] px-4 py-2 text-sm font-medium text-white hover:bg-[#047857] dark:hover:bg-[#10B981] disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {savingSettings ? t('app.saving') : t('app.save')}
          </button>
        </form>
      </section>

      <section className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-6">
        <div className="flex items-center gap-2 mb-4 pb-3 border-b border-[#D1D9D6] dark:border-[#23302C]">
          <PackageCheck className="h-4 w-4 text-[#52605B] dark:text-[#94A39E]" />
          <h2 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
            {t('adminSettings.compatibilitySection')}
          </h2>
        </div>

        <form onSubmit={handleAddRule} className="grid grid-cols-1 sm:grid-cols-4 gap-3 mb-5">
          <input
            type="text"
            required
            value={newRule.category_a}
            onChange={(e) => setNewRule((p) => ({ ...p, category_a: e.target.value }))}
            placeholder={t('adminSettings.categoryA')}
            className="rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
          />
          <input
            type="text"
            required
            value={newRule.category_b}
            onChange={(e) => setNewRule((p) => ({ ...p, category_b: e.target.value }))}
            placeholder={t('adminSettings.categoryB')}
            className="rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
          />
          <select
            value={newRule.is_compatible}
            onChange={(e) => setNewRule((p) => ({ ...p, is_compatible: e.target.value }))}
            className="rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
          >
            <option value="false">{t('adminSettings.incompatible')}</option>
            <option value="true">{t('adminSettings.compatible')}</option>
          </select>
          <button
            type="submit"
            disabled={addingRule}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-[#065F46] dark:bg-[#059669] px-4 py-2 text-sm font-medium text-white hover:bg-[#047857] dark:hover:bg-[#10B981] disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            {t('adminSettings.addRule')}
          </button>
        </form>

        <div className="border border-[#D1D9D6] dark:border-[#23302C] rounded-md overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F4F7F6] dark:bg-[#0E1412] border-b border-[#D1D9D6] dark:border-[#23302C] text-[#52605B] dark:text-[#94A39E]">
              <tr>
                <th className="px-4 py-2.5 font-medium">{t('adminSettings.categoryA')}</th>
                <th className="px-4 py-2.5 font-medium">{t('adminSettings.categoryB')}</th>
                <th className="px-4 py-2.5 font-medium">{t('adminSettings.ruleType')}</th>
                <th className="px-4 py-2.5 font-medium text-right">{t('app.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D1D9D6] dark:divide-[#23302C]">
              {rules.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-[#52605B] dark:text-[#94A39E]">
                    {t('adminSettings.noRules')}
                  </td>
                </tr>
              ) : (
                rules.map((rule) => (
                  <tr key={rule.id} className="hover:bg-[#F4F7F6] dark:hover:bg-[#192320]">
                    <td className="px-4 py-2.5 text-[#0F1412] dark:text-[#F1F5F3]">
                      {rule.category_a}
                    </td>
                    <td className="px-4 py-2.5 text-[#0F1412] dark:text-[#F1F5F3]">
                      {rule.category_b}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`font-medium ${
                          rule.is_compatible
                            ? 'text-[#0F1412] dark:text-[#F1F5F3]'
                            : 'text-[#DC2626] dark:text-[#EF4444]'
                        }`}
                      >
                        {rule.is_compatible
                          ? t('adminSettings.compatible')
                          : t('adminSettings.incompatible')}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteRule(rule.id)}
                        title={t('app.delete')}
                        className="p-1.5 rounded border border-[#D1D9D6] dark:border-[#23302C] text-[#DC2626] dark:text-[#EF4444] hover:bg-[#FEF2F2] dark:hover:bg-[#EF4444]/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
