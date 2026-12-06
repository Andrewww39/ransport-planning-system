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
  Navigation,
  Package,
  Route as RouteIcon,
  Settings,
  Truck,
  User,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';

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
              ? 'bg-[#334155] text-white'
              : 'text-[#CBD5E1] hover:bg-[#334155]/60 hover:text-white'
          }`
        }
      >
        <Icon className="h-4 w-4 shrink-0" />
        <span>{t(item.key)}</span>
      </NavLink>
    );
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#0F172A]/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 w-60 bg-[#1E293B] text-white flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-[#334155]">
          <Link to="/" className="flex items-center gap-2.5 text-white font-semibold text-base">
            <Truck className="h-5 w-5 text-[#CBD5E1]" />
            <span>{t('app.shortName')}</span>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 text-[#CBD5E1] hover:text-white"
            aria-label={t('app.close')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {primaryItems.map(renderNavLink)}
          {adminItems.length > 0 && (
            <div className="pt-3 mt-3 border-t border-[#334155] space-y-1">
              {adminItems.map(renderNavLink)}
            </div>
          )}
        </nav>

        <div className="px-4 py-3 border-t border-[#334155] text-xs text-[#94A3B8]">
          {t(`roles.${user?.role}`)}
        </div>
      </aside>

      <div className="lg:pl-60 min-h-screen flex flex-col">
        <header className="sticky top-0 z-20 h-14 bg-white border-b border-[#E2E8F0] px-4 lg:px-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded-md border border-[#E2E8F0] text-[#0F172A] hover:bg-[#F8FAFC]"
              aria-label="Menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-base font-semibold text-[#0F172A]">{t(titleKey)}</h1>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative p-2 rounded-md border border-[#E2E8F0] bg-white text-[#0F172A] hover:bg-[#F8FAFC]"
                aria-label={t('notifications.title')}
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded bg-[#DC2626] text-white text-[11px] font-medium flex items-center justify-center">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-[#E2E8F0] rounded-md shadow-sm z-30">
                  <div className="px-3.5 py-2.5 border-b border-[#E2E8F0] flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#0F172A]">
                      {t('notifications.title')}
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllRead}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#1E293B] hover:text-[#0F172A]"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        {t('notifications.markAllRead')}
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-[#E2E8F0]">
                    {notifications.length === 0 ? (
                      <p className="px-3.5 py-6 text-center text-sm text-[#64748B]">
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
                          className={`w-full text-left px-3.5 py-2.5 hover:bg-[#F8FAFC] transition-colors ${
                            n.is_read ? 'bg-white' : 'bg-[#F8FAFC]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span
                              className={`text-sm ${
                                n.is_read ? 'font-normal text-[#0F172A]' : 'font-semibold text-[#0F172A]'
                              }`}
                            >
                              {n.title}
                            </span>
                            {!n.is_read && (
                              <span className="mt-1.5 h-2 w-2 rounded-full bg-[#1E293B] shrink-0" />
                            )}
                          </div>
                          <p className="text-xs text-[#64748B] mt-0.5">{n.message}</p>
                          <p className="text-[11px] text-[#64748B] mt-1">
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
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-[#E2E8F0] bg-white text-sm text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              <User className="h-4 w-4 text-[#64748B]" />
              <span className="hidden sm:inline max-w-[160px] truncate">{user?.full_name}</span>
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#E2E8F0] bg-white text-sm text-[#0F172A] hover:bg-[#F8FAFC]"
              title={t('nav.logout')}
            >
              <LogOut className="h-4 w-4 text-[#64748B]" />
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
