import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, CheckCircle2, Lock, Save, User } from 'lucide-react';
import api, { extractApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function ProfilePage() {
  const { t } = useTranslation();
  const { user, refreshUser } = useAuth();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdMsg, setPwdMsg] = useState('');
  const [pwdErr, setPwdErr] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name || '');
      setPhone(user.phone || '');
    }
  }, [user]);

  const handleProfileSave = async (e) => {
    e.preventDefault();
    setProfileErr('');
    setProfileMsg('');
    setSavingProfile(true);
    try {
      await api.patch('/auth/me', {
        full_name: fullName,
        phone: phone.trim() || null,
      });
      await refreshUser();
      setProfileMsg(t('profile.profileSaved'));
    } catch (err) {
      setProfileErr(extractApiError(err, t));
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordSave = async (e) => {
    e.preventDefault();
    setPwdErr('');
    setPwdMsg('');
    if (newPassword !== confirmPassword) {
      setPwdErr(t('auth.passwordsMismatch'));
      return;
    }
    setSavingPwd(true);
    try {
      await api.patch('/auth/me', {
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwdMsg(t('profile.passwordSaved'));
    } catch (err) {
      setPwdErr(extractApiError(err, t));
    } finally {
      setSavingPwd(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <section className="bg-white border border-[#E2E8F0] rounded-lg p-6">
        <div className="flex items-center gap-2 mb-4 pb-3 border-b border-[#E2E8F0]">
          <User className="h-4 w-4 text-[#64748B]" />
          <h2 className="text-base font-semibold text-[#0F172A]">{t('profile.personalData')}</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5 text-sm">
          <div>
            <span className="text-[#64748B] block">{t('profile.emailLabel')}</span>
            <span className="font-medium text-[#0F172A]">{user?.email}</span>
          </div>
          <div>
            <span className="text-[#64748B] block">{t('profile.roleLabel')}</span>
            <span className="font-medium text-[#0F172A]">{t(`roles.${user?.role}`)}</span>
          </div>
        </div>

        {profileErr && (
          <div className="mb-4 flex items-start gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-sm text-[#DC2626]">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{profileErr}</span>
          </div>
        )}
        {profileMsg && (
          <div className="mb-4 flex items-start gap-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-sm text-[#0F172A]">
            <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-[#1E293B]" />
            <span>{profileMsg}</span>
          </div>
        )}

        <form onSubmit={handleProfileSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-[#0F172A] mb-1">
                {t('auth.fullName')}
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E293B] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#0F172A] mb-1">
                {t('auth.phone')}
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E293B] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 rounded-md bg-[#1E293B] px-4 py-2 text-sm font-medium text-white hover:bg-[#0F172A] disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {savingProfile ? t('app.saving') : t('profile.updateProfile')}
          </button>
        </form>
      </section>

      <section className="bg-white border border-[#E2E8F0] rounded-lg p-6">
        <div className="flex items-center gap-2 mb-4 pb-3 border-b border-[#E2E8F0]">
          <Lock className="h-4 w-4 text-[#64748B]" />
          <h2 className="text-base font-semibold text-[#0F172A]">{t('profile.security')}</h2>
        </div>

        {pwdErr && (
          <div className="mb-4 flex items-start gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-sm text-[#DC2626]">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{pwdErr}</span>
          </div>
        )}
        {pwdMsg && (
          <div className="mb-4 flex items-start gap-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-sm text-[#0F172A]">
            <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-[#1E293B]" />
            <span>{pwdMsg}</span>
          </div>
        )}

        <form onSubmit={handlePasswordSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-[#0F172A] mb-1">
                {t('profile.currentPassword')}
              </label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E293B] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#0F172A] mb-1">
                {t('profile.newPassword')}
              </label>
              <input
                type="password"
                required
                minLength={8}
                maxLength={64}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E293B] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#0F172A] mb-1">
                {t('profile.confirmPassword')}
              </label>
              <input
                type="password"
                required
                minLength={8}
                maxLength={64}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E293B] focus:outline-none"
              />
            </div>
          </div>

          <p className="text-xs text-[#64748B]">{t('auth.passwordHint')}</p>

          <button
            type="submit"
            disabled={savingPwd}
            className="inline-flex items-center gap-2 rounded-md bg-[#1E293B] px-4 py-2 text-sm font-medium text-white hover:bg-[#0F172A] disabled:opacity-60"
          >
            <Lock className="h-4 w-4" />
            {savingPwd ? t('app.saving') : t('profile.changePassword')}
          </button>
        </form>
      </section>
    </div>
  );
}
