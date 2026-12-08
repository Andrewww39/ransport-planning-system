import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  BarChart3,
  KeyRound,
  LayoutDashboard,
  Map,
  Navigation,
  Package,
  Route as RouteIcon,
  Settings,
  Truck,
  User,
  Users,
} from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function HomePage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [stats, setStats] = useState({
    kpi: null,
    settings: null,
    activeUsersCount: null,
    activeKeysCount: null,
    driverActiveCount: null,
  });

  useEffect(() => {
    let active = true;
    const role = user?.role;
    if (!role) return undefined;

    const loadCounters = async () => {
      if (role === 'driver') {
        try {
          const res = await api.get('/driver/routes');
          const list = Array.isArray(res.data) ? res.data : [];
          const count = list.filter(
            (r) => r.status === 'approved' || r.status === 'in_progress'
          ).length;
          if (active) setStats((s) => ({ ...s, driverActiveCount: count }));
        } catch {
          // keep hub accessible even if offline
        }
        return;
      }

      if (role === 'admin') {
        const [usersRes, keysRes, settingsRes] = await Promise.all([
          api.get('/admin/users').catch(() => null),
          api.get('/admin/keys', { params: { status_filter: 'active' } }).catch(() => null),
          api.get('/analytics/settings').catch(() => null),
        ]);
        if (!active) return;
        const usersList = Array.isArray(usersRes?.data) ? usersRes.data : null;
        setStats({
          kpi: null,
          settings: settingsRes?.data || null,
          activeUsersCount: usersList ? usersList.filter((u) => u.is_active).length : null,
          activeKeysCount: Array.isArray(keysRes?.data) ? keysRes.data.length : null,
          driverActiveCount: null,
        });
        return;
      }

      const [kpiRes, settingsRes] = await Promise.all([
        api.get('/analytics/kpi').catch(() => null),
        api.get('/analytics/settings').catch(() => null),
      ]);
      if (!active) return;
      setStats({
        kpi: kpiRes?.data || null,
        settings: settingsRes?.data || null,
        activeUsersCount: null,
        activeKeysCount: null,
        driverActiveCount: null,
      });
    };

    loadCounters();
    return () => {
      active = false;
    };
  }, [user?.role]);

  const kpi = stats.kpi;
  const isDriver = user?.role === 'driver';
  const isAdmin = user?.role === 'admin';
  const isDispatcher = user?.role === 'dispatcher';

  const cards = [];

  if (isDispatcher) {
    cards.push(
      {
        to: '/dashboard',
        icon: LayoutDashboard,
        title: t('nav.dashboard'),
        desc: t('home.dashboardDesc'),
        badge:
          kpi && kpi.unallocated_orders > 0
            ? {
                text: t('home.unallocatedAlert', { count: kpi.unallocated_orders }),
                alert: true,
              }
            : kpi
            ? {
                text: t('home.activeCount', { count: kpi.active_routes }),
                alert: false,
              }
            : null,
      },
      {
        to: '/orders',
        icon: Package,
        title: t('nav.orders'),
        desc: t('home.ordersDesc'),
        badge: kpi ? { text: t('home.newCount', { count: kpi.new_orders }), alert: false } : null,
      },
      {
        to: '/vehicles',
        icon: Truck,
        title: t('nav.vehicles'),
        desc: t('home.vehiclesDesc'),
        badge: kpi
          ? { text: t('home.availableCount', { count: kpi.available_vehicles }), alert: false }
          : null,
      },
      {
        to: '/planning',
        icon: RouteIcon,
        title: t('nav.planning'),
        desc: t('home.planningDesc'),
        badge: kpi
          ? { text: t('home.readyToPlan', { count: kpi.new_orders }), alert: false }
          : null,
      },
      {
        to: '/routes',
        icon: Map,
        title: t('nav.routes'),
        desc: t('home.routesDesc'),
        badge: kpi
          ? { text: t('home.activeCount', { count: kpi.active_routes }), alert: false }
          : null,
      },
      {
        to: '/profitability',
        icon: BarChart3,
        title: t('nav.profitability'),
        desc: t('home.profitabilityDesc'),
        badge: kpi
          ? {
              text: t('home.avgMarginTag', {
                pct: Number(kpi.avg_profit_margin_pct ?? 0).toFixed(1),
              }),
              alert:
                stats.settings != null &&
                Number(kpi.avg_profit_margin_pct ?? 0) <
                  Number(stats.settings.min_profit_margin_pct ?? 0),
            }
          : null,
      }
    );
  }

  if (isAdmin) {
    cards.push(
      {
        to: '/admin/users',
        icon: Users,
        title: t('nav.adminUsers'),
        desc: t('home.adminUsersDesc'),
        badge:
          stats.activeUsersCount !== null
            ? { text: t('home.activeCount', { count: stats.activeUsersCount }), alert: false }
            : null,
      },
      {
        to: '/admin/keys',
        icon: KeyRound,
        title: t('nav.adminKeys'),
        desc: t('home.adminKeysDesc'),
        badge:
          stats.activeKeysCount !== null
            ? { text: t('home.activeKeysCount', { count: stats.activeKeysCount }), alert: false }
            : null,
      },
      {
        to: '/admin/settings',
        icon: Settings,
        title: t('nav.adminSettings'),
        desc: t('home.adminSettingsDesc'),
        badge: stats.settings
          ? {
              text: t('home.minMarginTag', {
                pct: Number(stats.settings.min_profit_margin_pct ?? 0).toFixed(1),
              }),
              alert: false,
            }
          : null,
      },
      {
        to: '/profile',
        icon: User,
        title: t('nav.profile'),
        desc: t('home.profileDesc'),
        badge: null,
      }
    );
  }

  if (isDriver) {
    cards.push(
      {
        to: '/driver',
        icon: Navigation,
        title: t('nav.driverRoutes'),
        desc: t('home.driverRoutesDesc'),
        badge:
          stats.driverActiveCount !== null
            ? { text: t('home.activeCount', { count: stats.driverActiveCount }), alert: false }
            : null,
      },
      {
        to: '/profile',
        icon: User,
        title: t('nav.profile'),
        desc: t('home.profileDesc'),
        badge: null,
      }
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm px-6 py-5">
        <p className="text-xs font-medium uppercase tracking-wider text-[#065F46] dark:text-[#10B981]">
          {t(`roles.${user?.role}`)}
        </p>
        <h2 className="mt-1 text-xl font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
          {t('home.welcome', { name: user?.full_name || '' })}
        </h2>
        <p className="mt-1 text-sm text-[#52605B] dark:text-[#94A39E]">{t('home.subtitle')}</p>
      </div>

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.to}
              to={card.to}
              className="group bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-6 flex flex-col justify-between gap-5 transition-colors duration-150 hover:border-[#059669] dark:hover:border-[#10B981] hover:bg-[#ECFDF5] dark:hover:bg-[#10B981]/10"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="h-12 w-12 rounded-lg bg-[#F4F7F6] dark:bg-[#0E1412] border border-[#D1D9D6] dark:border-[#23302C] flex items-center justify-center text-[#0F1412] dark:text-[#F1F5F3] transition-colors duration-150 group-hover:bg-[#065F46] dark:group-hover:bg-[#059669] group-hover:border-[#065F46] dark:group-hover:border-[#059669] group-hover:text-white">
                  <Icon className="h-6 w-6 transition-colors duration-150" />
                </div>

                {card.badge && (
                  <span
                    className={`inline-flex items-center rounded-md px-2.5 py-1 text-xs font-medium border ${
                      card.badge.alert
                        ? 'bg-[#FEF2F2] dark:bg-[#EF4444]/10 border-[#FECACA] dark:border-[#EF4444]/40 text-[#DC2626] dark:text-[#EF4444]'
                        : 'bg-[#F4F7F6] dark:bg-[#0E1412] border-[#D1D9D6] dark:border-[#23302C] text-[#065F46] dark:text-[#10B981] group-hover:bg-white dark:group-hover:bg-[#131A18] group-hover:border-[#059669]/40 dark:group-hover:border-[#10B981]/40'
                    }`}
                  >
                    {card.badge.text}
                  </span>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3] group-hover:text-[#064E3B] dark:group-hover:text-[#10B981] transition-colors duration-150">
                    {card.title}
                  </h3>
                  <ArrowRight className="h-4 w-4 text-[#52605B] dark:text-[#94A39E] group-hover:text-[#065F46] dark:group-hover:text-[#10B981] transition-colors duration-150 shrink-0" />
                </div>
                <p className="mt-1.5 text-sm text-[#52605B] dark:text-[#94A39E]">{card.desc}</p>
              </div>
            </Link>
          );
        })}
      </section>
    </div>
  );
}
