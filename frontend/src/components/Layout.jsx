import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  BarChart3,
  Bell,
  CheckCheck,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  Moon,
  Navigation,
  Package,
  Route as RouteIcon,
  Settings,
  Sun,
  Truck,
  User,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { useTheme } from '../context/ThemeContext';

const DISPATCHER_ITEMS = [
  { to: '/dashboard', key: 'nav.dashboard', icon: LayoutDashboard },
  { to: '/orders', key: 'nav.orders', icon: Package },
  { to: '/vehicles', key: 'nav.vehicles', icon: Truck },
  { to: '/planning', key: 'nav.planning', icon: RouteIcon },
  { to: '/routes', key: 'nav.routes', icon: Map },
  { to: '/profitability', key: 'nav.profitability', icon: BarChart3 },
];

const ADMIN_ITEMS = [
  { to: '/admin/users', key: 'nav.adminUsers', icon: Users },
  { to: '/admin/keys', key: 'nav.adminKeys', icon: KeyRound },
  { to: '/admin/settings', key: 'nav.adminSettings', icon: Settings },
];

const DRIVER_ITEMS = [{ to: '/driver', key: 'nav.driverRoutes', icon: Navigation }];

const PAGE_TITLE_MAP = {
  '/home': 'nav.home',
  '/dashboard': 'nav.dashboard',
  '/orders': 'nav.orders',
  '/vehicles': 'nav.vehicles',
  '/planning': 'nav.planning',
  '/routes': 'nav.routes',
  '/profitability': 'nav.profitability',
  '/admin/users': 'nav.adminUsers',
  '/admin/keys': 'nav.adminKeys',
  '/admin/settings': 'nav.adminSettings',
  '/driver': 'nav.driverRoutes',
  '/profile': 'nav.profile',
};

function formatNotifTime(iso) {
  if (!iso) return '';
  const dt = new Date(iso);
  return dt.toLocaleString('uk-UA', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function Layout() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const { notifications, unreadCount, markAsRead, markAllRead } = useNotifications();
  const { isDark, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef(null);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const primaryItems = user?.role === 'driver' ? DRIVER_ITEMS : DISPATCHER_ITEMS;
  const adminItems = user?.role === 'admin' ? ADMIN_ITEMS : [];
  const titleKey = location.pathname.startsWith('/routes/')
    ? 'routeDetail.title'
    : PAGE_TITLE_MAP[location.pathname] || 'app.title';

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const renderNavLink = (item) => {
    const Icon = item.icon;
    return (
      <NavLink
        key={item.to}
        to={item.to}
        className={({ isActive }) =>
          `flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
            isActive
              ? 'bg-[#065F46] dark:bg-[#059669] text-white'
              : 'text-[#A7B5B0] hover:bg-[#1F2926] dark:hover:bg-[#1A2421] hover:text-white'
          }`
        }
      >
        <Icon className="h-4 w-4 shrink-0" />
        <span>{t(item.key)}</span>
      </NavLink>
    );
  };

  return (
    <div className="min-h-screen bg-[#E8ECEB] dark:bg-[#0B0F0E] text-[#0F1412] dark:text-[#F1F5F3]">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#0D1110]/50 dark:bg-black/70 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 w-60 bg-[#0D1110] dark:bg-[#060908] dark:border-r dark:border-[#1A2421] text-white flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-[#1F2926] dark:border-[#1A2421]">
          <Link
            to="/home"
            className="flex items-center gap-2.5 text-white font-semibold text-base hover:text-[#ECFDF5] transition-colors"
          >
            <Truck className="h-5 w-5 text-[#10B981]" />
            <span>{t('app.shortName')}</span>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 text-[#A7B5B0] hover:text-white"
            aria-label={t('app.close')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {primaryItems.map(renderNavLink)}
          {adminItems.length > 0 && (
            <div className="pt-3 mt-3 border-t border-[#1F2926] dark:border-[#1A2421] space-y-1">
              {adminItems.map(renderNavLink)}
            </div>
          )}
        </nav>

        <div className="px-3 py-3 border-t border-[#1F2926] dark:border-[#1A2421] space-y-2.5">
          <button
            type="button"
            onClick={toggleTheme}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium text-[#A7B5B0] hover:bg-[#1F2926] dark:hover:bg-[#1A2421] hover:text-white transition-colors"
          >
            {isDark ? (
              <Sun className="h-4 w-4 shrink-0 text-[#10B981]" />
            ) : (
              <Moon className="h-4 w-4 shrink-0 text-[#10B981]" />
            )}
            <span>{isDark ? t('theme.light') : t('theme.dark')}</span>
          </button>
          <div className="px-3 text-xs text-[#8E9E98] dark:text-[#94A39E]">
            {t(`roles.${user?.role}`)}
          </div>
        </div>
      </aside>

      <div className="lg:pl-60 min-h-screen flex flex-col">
        <header className="sticky top-0 z-20 h-14 bg-white dark:bg-[#131A18] border-b border-[#D1D9D6] dark:border-[#23302C] shadow-sm px-4 lg:px-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded-md border border-[#D1D9D6] dark:border-[#23302C] text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
              aria-label="Menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
              {t(titleKey)}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative p-2 rounded-md border border-[#D1D9D6] dark:border-[#23302C] bg-white dark:bg-[#0E1412] text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
                aria-label={t('notifications.title')}
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded bg-[#DC2626] dark:bg-[#EF4444] text-white text-[11px] font-medium flex items-center justify-center">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-md shadow-sm z-30">
                  <div className="px-3.5 py-2.5 border-b border-[#D1D9D6] dark:border-[#23302C] flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
                      {t('notifications.title')}
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllRead}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#065F46] dark:text-[#10B981] hover:text-[#047857] dark:hover:text-[#059669]"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        {t('notifications.markAllRead')}
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-[#D1D9D6] dark:divide-[#23302C]">
                    {notifications.length === 0 ? (
                      <p className="px-3.5 py-6 text-center text-sm text-[#52605B] dark:text-[#94A39E]">
                        {t('notifications.empty')}
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            if (!n.is_read) {
                              markAsRead(n.id);
                            }
                          }}
                          className={`w-full text-left px-3.5 py-2.5 hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421] transition-colors ${
                            n.is_read
                              ? 'bg-white dark:bg-[#131A18]'
                              : 'bg-[#ECFDF5] dark:bg-[#10B981]/10'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span
                              className={`text-sm ${
                                n.is_read
                                  ? 'font-normal text-[#0F1412] dark:text-[#F1F5F3]'
                                  : 'font-semibold text-[#0F1412] dark:text-[#F1F5F3]'
                              }`}
                            >
                              {n.title}
                            </span>
                            {!n.is_read && (
                              <span className="mt-1.5 h-2 w-2 rounded-full bg-[#065F46] dark:bg-[#10B981] shrink-0" />
                            )}
                          </div>
                          <p className="text-xs text-[#52605B] dark:text-[#94A39E] mt-0.5">
                            {n.message}
                          </p>
                          <p className="text-[11px] text-[#52605B] dark:text-[#94A39E] mt-1">
                            {formatNotifTime(n.created_at)}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <Link
              to="/profile"
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-[#D1D9D6] dark:border-[#23302C] bg-white dark:bg-[#0E1412] text-sm text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
            >
              <User className="h-4 w-4 text-[#52605B] dark:text-[#94A39E]" />
              <span className="hidden sm:inline max-w-[160px] truncate">{user?.full_name}</span>
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#D1D9D6] dark:border-[#23302C] bg-white dark:bg-[#0E1412] text-sm text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
              title={t('nav.logout')}
            >
              <LogOut className="h-4 w-4 text-[#52605B] dark:text-[#94A39E]" />
              <span className="hidden md:inline">{t('nav.logout')}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
