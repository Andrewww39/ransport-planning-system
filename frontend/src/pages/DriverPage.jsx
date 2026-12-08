import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  CheckCircle2,
  Clock,
  List,
  Loader2,
  Map as MapIcon,
  MapPin,
  Package,
  RefreshCw,
  Truck,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import api, { extractApiError } from '../api/client';
import RouteMap from '../components/RouteMap';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { formatTime } from '../utils/format';
import {
  applyQueueToRoutes,
  enqueueEvent,
  getQueue,
  isNetworkError,
  loadCachedRoutes,
  saveCachedRoutes,
  syncQueue,
} from '../utils/offlineQueue';

const ACTIVE_STATUSES = new Set(['approved', 'in_progress']);
const COMPLETED_STATUSES = new Set(['completed', 'archived']);

export default function DriverPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { latestEvent } = useNotifications();

  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [routes, setRoutes] = useState(() =>
    applyQueueToRoutes(loadCachedRoutes(user?.id), getQueue(user?.id))
  );
  const [pendingQueue, setPendingQueue] = useState(() => getQueue(user?.id));
  const [feedTab, setFeedTab] = useState('active');
  const [selectedRouteId, setSelectedRouteId] = useState(null);
  const [detailTab, setDetailTab] = useState('stops');
  const [expandedStopId, setExpandedStopId] = useState(null);

  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [wsBanner, setWsBanner] = useState(null);
  const [failTarget, setFailTarget] = useState(null);

  const lastWsIdRef = useRef(null);

  const refreshLocalState = useCallback(
    (rawRoutes) => {
      const queue = getQueue(user?.id);
      setPendingQueue(queue);
      setRoutes(applyQueueToRoutes(rawRoutes, queue));
    },
    [user?.id]
  );

  const loadRoutes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/driver/routes');
      const raw = Array.isArray(res.data) ? res.data : [];
      saveCachedRoutes(user?.id, raw);
      refreshLocalState(raw);
      setError('');
    } catch (err) {
      const cached = loadCachedRoutes(user?.id);
      refreshLocalState(cached);
      if (!isNetworkError(err) || cached.length === 0) {
        setError(extractApiError(err, t));
      }
    } finally {
      setLoading(false);
    }
  }, [user?.id, refreshLocalState, t]);

  const handleSync = useCallback(async () => {
    const queue = getQueue(user?.id);
    if (queue.length === 0) {
      await loadRoutes();
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }
    setSyncing(true);
    setError('');
    try {
      const result = await syncQueue(user?.id, api);
      setPendingQueue([]);
      if (result.errors.length > 0) {
        setError(result.errors.join('; '));
      } else {
        setNotice(t('driver.syncDone', { count: result.synced_count }));
      }
      await loadRoutes();
    } catch (err) {
      if (!isNetworkError(err)) {
        setError(extractApiError(err, t));
      }
    } finally {
      setSyncing(false);
    }
  }, [user?.id, loadRoutes, t]);

  useEffect(() => {
    loadRoutes();
  }, [loadRoutes]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      if (getQueue(user?.id).length > 0) {
        handleSync();
      } else {
        loadRoutes();
      }
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [user?.id, handleSync, loadRoutes]);

  useEffect(() => {
    if (
      latestEvent &&
      latestEvent.type === 'route_assigned' &&
      latestEvent.id !== lastWsIdRef.current
    ) {
      lastWsIdRef.current = latestEvent.id;
      setWsBanner({
        title: latestEvent.title || t('driver.newRouteAssigned'),
        message: latestEvent.message || '',
      });
      loadRoutes();
    }
  }, [latestEvent, loadRoutes, t]);

  const activeRoutes = useMemo(
    () => routes.filter((r) => ACTIVE_STATUSES.has(r.status)),
    [routes]
  );

  const completedRoutes = useMemo(
    () => routes.filter((r) => COMPLETED_STATUSES.has(r.status)),
    [routes]
  );

  const displayedRoutes = feedTab === 'active' ? activeRoutes : completedRoutes;

  const selectedRoute = useMemo(
    () => routes.find((r) => r.id === selectedRouteId) || null,
    [routes, selectedRouteId]
  );

  const firstPendingStopId = useMemo(() => {
    if (!selectedRoute) return null;
    const found = (selectedRoute.stops || []).find((s) => s.status === 'pending');
    return found ? found.id : null;
  }, [selectedRoute]);

  const depotForMap = useMemo(() => {
    const firstPt = selectedRoute?.geometry?.coordinates?.[0];
    if (Array.isArray(firstPt) && firstPt.length >= 2) {
      return {
        lat: firstPt[1],
        lon: firstPt[0],
        address: t('routeDetail.depotLabel'),
      };
    }
    return { lat: null, lon: null, address: '' };
  }, [selectedRoute, t]);

  const queueAndApplyOptimistic = (event) => {
    const nextQueue = enqueueEvent(user?.id, event);
    setPendingQueue(nextQueue);
    setRoutes((prev) => applyQueueToRoutes(prev, [event]));
    setNotice(t('driver.queuedOffline'));
  };

  const handleConfirmRoute = async (routeId) => {
    setError('');
    setNotice('');
    setBusyId(`route-${routeId}`);
    const nowIso = new Date().toISOString();

    if (!isOnline) {
      queueAndApplyOptimistic({
        type: 'confirm_route',
        id: routeId,
        confirmed_at: nowIso,
      });
      setSelectedRouteId(routeId);
      setDetailTab('stops');
      setBusyId(null);
      return;
    }

    try {
      const res = await api.post(`/driver/routes/${routeId}/confirm`);
      const updated = res.data;
      const cached = loadCachedRoutes(user?.id);
      const nextRaw = cached.some((r) => r.id === updated.id)
        ? cached.map((r) => (r.id === updated.id ? updated : r))
        : [updated, ...cached];
      saveCachedRoutes(user?.id, nextRaw);
      refreshLocalState(nextRaw);
      setSelectedRouteId(routeId);
      setDetailTab('stops');
    } catch (err) {
      if (isNetworkError(err)) {
        queueAndApplyOptimistic({
          type: 'confirm_route',
          id: routeId,
          confirmed_at: nowIso,
        });
        setSelectedRouteId(routeId);
        setDetailTab('stops');
      } else {
        setError(extractApiError(err, t));
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateStop = async (stop, nextStatus) => {
    setError('');
    setNotice('');
    setBusyId(`stop-${stop.id}`);
    setFailTarget(null);
    const confirmedAt = new Date().toISOString();

    if (!isOnline) {
      queueAndApplyOptimistic({
        type: 'update_stop',
        id: stop.id,
        status: nextStatus,
        confirmed_at: confirmedAt,
      });
      setExpandedStopId(null);
      setBusyId(null);
      return;
    }

    try {
      const res = await api.patch(`/driver/stops/${stop.id}/status`, {
        status: nextStatus,
        confirmed_at: confirmedAt,
      });
      const out = res.data;
      const cached = loadCachedRoutes(user?.id);
      const nextRaw = cached.map((r) => {
        if (r.id !== out.route_id) return r;
        return {
          ...r,
          status: out.route_status,
          stops: (r.stops || []).map((s) => (s.id === out.stop.id ? out.stop : s)),
        };
      });
      saveCachedRoutes(user?.id, nextRaw);
      refreshLocalState(nextRaw);
      setExpandedStopId(null);
      if (out.route_completed) {
        setNotice(t('driver.routeCompletedNotice'));
      }
    } catch (err) {
      if (isNetworkError(err)) {
        queueAndApplyOptimistic({
          type: 'update_stop',
          id: stop.id,
          status: nextStatus,
          confirmed_at: confirmedAt,
        });
        setExpandedStopId(null);
      } else {
        setError(extractApiError(err, t));
      }
    } finally {
      setBusyId(null);
    }
  };

  const pendingCount = pendingQueue.length;
  let networkText = t('driver.online');
  if (!isOnline && pendingCount > 0) {
    networkText = t('driver.offlinePending', { count: pendingCount });
  } else if (!isOnline) {
    networkText = t('driver.offline');
  } else if (pendingCount > 0) {
    networkText = t('driver.onlinePending', { count: pendingCount });
  }

  return (
    <div className="max-w-2xl mx-auto space-y-4 pb-8">
      {wsBanner && (
        <div className="bg-white dark:bg-[#131A18] border border-[#065F46] dark:border-[#10B981] rounded-lg shadow-sm p-3.5 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Bell className="h-5 w-5 text-[#065F46] dark:text-[#10B981] shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-semibold text-[#0F1412] dark:text-[#F1F5F3]">{wsBanner.title}</p>
              {wsBanner.message && (
                <p className="text-[#52605B] dark:text-[#94A39E] mt-0.5">{wsBanner.message}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setWsBanner(null)}
            className="p-2 text-[#52605B] dark:text-[#94A39E] hover:text-[#0F1412] dark:hover:text-[#F1F5F3]"
            aria-label={t('app.close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div
        className={`rounded-lg border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-[#131A18] shadow-sm ${
          !isOnline
            ? 'border-[#FECACA] dark:border-[#EF4444]/40'
            : 'border-[#D1D9D6] dark:border-[#23302C]'
        }`}
      >
        <div className="flex items-center gap-2 text-sm">
          {isOnline ? (
            <Wifi className="h-4 w-4 text-[#065F46] dark:text-[#10B981] shrink-0" />
          ) : (
            <WifiOff className="h-4 w-4 text-[#DC2626] dark:text-[#EF4444] shrink-0" />
          )}
          <span
            className={
              !isOnline
                ? 'text-[#DC2626] dark:text-[#EF4444] font-medium'
                : 'text-[#0F1412] dark:text-[#F1F5F3]'
            }
          >
            {networkText}
          </span>
        </div>

        <button
          type="button"
          disabled={syncing || loading || (!isOnline && pendingCount > 0)}
          onClick={pendingCount > 0 ? handleSync : loadRoutes}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3.5 py-2 text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421] disabled:opacity-50"
        >
          <RefreshCw
            className={`h-4 w-4 text-[#52605B] dark:text-[#94A39E] ${syncing || loading ? 'animate-spin' : ''}`}
          />
          <span>
            {syncing
              ? t('driver.syncing')
              : pendingCount > 0
              ? `${t('driver.syncBtn')} (${pendingCount})`
              : t('app.refresh')}
          </span>
        </button>
      </div>

      {error && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-[#FECACA] dark:border-[#EF4444]/40 bg-[#FEF2F2] dark:bg-[#EF4444]/10 px-4 py-3 text-sm text-[#DC2626] dark:text-[#EF4444]">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError('')} className="p-1.5">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-[#D1D9D6] dark:border-[#23302C] bg-white dark:bg-[#131A18] shadow-sm px-4 py-3 text-sm text-[#0F1412] dark:text-[#F1F5F3]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#065F46] dark:text-[#10B981] shrink-0" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice('')}
            className="p-1.5 text-[#52605B] dark:text-[#94A39E]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {!selectedRoute ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-[#D1D9D6] dark:border-[#23302C] bg-white dark:bg-[#131A18] shadow-sm p-1">
            <button
              type="button"
              onClick={() => setFeedTab('active')}
              className={`min-h-[44px] rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                feedTab === 'active'
                  ? 'bg-[#065F46] dark:bg-[#059669] text-white'
                  : 'text-[#52605B] dark:text-[#94A39E] hover:text-[#0F1412] dark:hover:text-[#F1F5F3]'
              }`}
            >
              {t('driver.tabActive')} ({activeRoutes.length})
            </button>
            <button
              type="button"
              onClick={() => setFeedTab('completed')}
              className={`min-h-[44px] rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                feedTab === 'completed'
                  ? 'bg-[#065F46] dark:bg-[#059669] text-white'
                  : 'text-[#52605B] dark:text-[#94A39E] hover:text-[#0F1412] dark:hover:text-[#F1F5F3]'
              }`}
            >
              {t('driver.tabCompleted')} ({completedRoutes.length})
            </button>
          </div>

          {loading && routes.length === 0 ? (
            <div className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm py-10 text-center text-sm text-[#52605B] dark:text-[#94A39E]">
              <Loader2 className="h-5 w-5 animate-spin inline-block mr-2" />
              {t('app.loading')}
            </div>
          ) : displayedRoutes.length === 0 ? (
            <div className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm py-10 text-center text-sm text-[#52605B] dark:text-[#94A39E]">
              {feedTab === 'active'
                ? t('driver.noActiveRoutes')
                : t('driver.noCompletedRoutes')}
            </div>
          ) : (
            <div className="space-y-3">
              {displayedRoutes.map((route) => {
                const doneStops = (route.stops || []).filter(
                  (s) => s.status === 'delivered' || s.status === 'failed'
                ).length;
                const totalStops = route.stops_count || (route.stops || []).length;

                return (
                  <article
                    key={route.id}
                    className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
                          {t('driver.routeCardTitle', { id: route.id })}
                        </h2>
                        <p className="text-sm text-[#52605B] dark:text-[#94A39E] mt-0.5">
                          {route.planned_date}
                        </p>
                      </div>
                      <span className="text-xs font-medium text-[#0F1412] dark:text-[#F1F5F3] px-2.5 py-1 rounded border border-[#D1D9D6] dark:border-[#23302C] bg-[#F4F7F6] dark:bg-[#0E1412]">
                        {t(`dashboard.routeStatuses.${route.status}`, {
                          defaultValue: route.status,
                        })}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-sm text-[#0F1412] dark:text-[#F1F5F3]">
                      <div className="flex items-center gap-2 min-w-0">
                        <Truck className="h-4 w-4 text-[#52605B] dark:text-[#94A39E] shrink-0" />
                        <span className="truncate">
                          {route.plate_number} · {route.model_name}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <MapPin className="h-4 w-4 text-[#52605B] dark:text-[#94A39E] shrink-0" />
                        <span>
                          {Number(route.total_distance_km).toFixed(1)} {t('app.km')} ·{' '}
                          {t('driver.stopsProgress', { done: doneStops, total: totalStops })}
                        </span>
                      </div>
                    </div>

                    {route.status === 'approved' ? (
                      <button
                        type="button"
                        disabled={busyId === `route-${route.id}`}
                        onClick={() => handleConfirmRoute(route.id)}
                        className="w-full min-h-[44px] rounded-md bg-[#065F46] dark:bg-[#059669] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#047857] dark:hover:bg-[#10B981] disabled:opacity-60 flex items-center justify-center gap-2"
                      >
                        {busyId === `route-${route.id}` && (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        )}
                        {busyId === `route-${route.id}`
                          ? t('driver.confirming')
                          : t('driver.confirmReadiness')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRouteId(route.id);
                          setDetailTab('stops');
                        }}
                        className="w-full min-h-[44px] rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-4 py-2.5 text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
                      >
                        {route.status === 'in_progress'
                          ? t('driver.openSheet')
                          : t('driver.viewDetails')}
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedRouteId(null);
                  setExpandedStopId(null);
                }}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
              >
                <ArrowLeft className="h-4 w-4 text-[#52605B] dark:text-[#94A39E]" />
                {t('driver.backToList')}
              </button>

              <span className="text-xs font-medium text-[#0F1412] dark:text-[#F1F5F3] px-2.5 py-1 rounded border border-[#D1D9D6] dark:border-[#23302C] bg-[#F4F7F6] dark:bg-[#0E1412]">
                {t(`dashboard.routeStatuses.${selectedRoute.status}`, {
                  defaultValue: selectedRoute.status,
                })}
              </span>
            </div>

            <div>
              <h2 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
                {t('driver.routeCardTitle', { id: selectedRoute.id })} · {selectedRoute.plate_number}
              </h2>
              <p className="text-sm text-[#52605B] dark:text-[#94A39E] mt-0.5">
                {selectedRoute.planned_date} · {Number(selectedRoute.total_distance_km).toFixed(1)}{' '}
                {t('app.km')} · {selectedRoute.model_name}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-lg border border-[#D1D9D6] dark:border-[#23302C] bg-white dark:bg-[#131A18] shadow-sm p-1">
            <button
              type="button"
              onClick={() => setDetailTab('stops')}
              className={`min-h-[44px] rounded-md px-3 py-2 text-sm font-medium inline-flex items-center justify-center gap-2 ${
                detailTab === 'stops'
                  ? 'bg-[#065F46] dark:bg-[#059669] text-white'
                  : 'text-[#52605B] dark:text-[#94A39E] hover:text-[#0F1412] dark:hover:text-[#F1F5F3]'
              }`}
            >
              <List className="h-4 w-4" />
              {t('driver.tabStops')}
            </button>
            <button
              type="button"
              onClick={() => setDetailTab('map')}
              className={`min-h-[44px] rounded-md px-3 py-2 text-sm font-medium inline-flex items-center justify-center gap-2 ${
                detailTab === 'map'
                  ? 'bg-[#065F46] dark:bg-[#059669] text-white'
                  : 'text-[#52605B] dark:text-[#94A39E] hover:text-[#0F1412] dark:hover:text-[#F1F5F3]'
              }`}
            >
              <MapIcon className="h-4 w-4" />
              {t('driver.tabMap')}
            </button>
          </div>

          {detailTab === 'map' ? (
            <div className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-2">
              <RouteMap
                depot={depotForMap}
                stops={selectedRoute.stops}
                geometry={selectedRoute.geometry}
                heightClass="h-[420px] sm:h-[480px]"
              />
            </div>
          ) : (
            <div className="space-y-3">
              {(selectedRoute.stops || []).map((stop) => {
                const isPending = stop.status === 'pending';
                const isCurrent =
                  selectedRoute.status === 'in_progress' && stop.id === firstPendingStopId;
                const showActions =
                  selectedRoute.status === 'in_progress' &&
                  isPending &&
                  (isCurrent || expandedStopId === stop.id);

                return (
                  <article
                    key={stop.id}
                    className={`bg-white dark:bg-[#131A18] border rounded-lg shadow-sm p-4 space-y-3 ${
                      isCurrent
                        ? 'border-[#065F46] dark:border-[#10B981]'
                        : 'border-[#D1D9D6] dark:border-[#23302C]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          className={`inline-flex items-center justify-center h-7 w-7 rounded-full text-xs font-bold shrink-0 text-white ${
                            stop.status === 'failed'
                              ? 'bg-[#DC2626] dark:bg-[#EF4444]'
                              : stop.status === 'delivered'
                              ? 'bg-[#52605B] dark:bg-[#64748B]'
                              : 'bg-[#065F46] dark:bg-[#059669]'
                          }`}
                        >
                          {stop.sequence_number}
                        </span>
                        <div className="min-w-0">
                          <h3 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
                            {stop.customer_name}
                          </h3>
                          {isCurrent && (
                            <span className="text-xs font-medium text-[#065F46] dark:text-[#10B981]">
                              {t('driver.currentStop')}
                            </span>
                          )}
                        </div>
                      </div>

                      <span
                        className={`text-xs font-medium shrink-0 ${
                          stop.status === 'failed'
                            ? 'text-[#DC2626] dark:text-[#EF4444]'
                            : 'text-[#52605B] dark:text-[#94A39E]'
                        }`}
                      >
                        {t(`routeDetail.stopStatuses.${stop.status}`, {
                          defaultValue: stop.status,
                        })}
                      </span>
                    </div>

                    <div className="space-y-1.5 text-sm text-[#0F1412] dark:text-[#F1F5F3]">
                      <div className="flex items-start gap-2">
                        <MapPin className="h-4 w-4 text-[#52605B] dark:text-[#94A39E] shrink-0 mt-0.5" />
                        <span>{stop.address}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[#52605B] dark:text-[#94A39E]">
                        <Clock className="h-4 w-4 shrink-0" />
                        <span>
                          {t('driver.windowLabel')}: {formatTime(stop.time_window_start)} –{' '}
                          {formatTime(stop.time_window_end)} · {t('driver.etaLabel')}:{' '}
                          {formatTime(stop.estimated_arrival)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-[#52605B] dark:text-[#94A39E]">
                        <Package className="h-4 w-4 shrink-0" />
                        <span>
                          {t('driver.cargoLabel')}: {stop.cargo_category} · {stop.weight_kg}{' '}
                          {t('app.kg')} · {stop.volume_m3} {t('app.m3')}
                        </span>
                      </div>
                    </div>

                    {showActions && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                        <button
                          type="button"
                          disabled={busyId === `stop-${stop.id}`}
                          onClick={() => handleUpdateStop(stop, 'delivered')}
                          className="min-h-[44px] w-full rounded-md bg-[#065F46] dark:bg-[#059669] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#047857] dark:hover:bg-[#10B981] disabled:opacity-60 inline-flex items-center justify-center gap-2"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          {t('driver.deliverBtn')}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === `stop-${stop.id}`}
                          onClick={() => setFailTarget(stop)}
                          className="min-h-[44px] w-full rounded-md border border-[#FECACA] dark:border-[#EF4444]/40 bg-white dark:bg-[#0E1412] px-4 py-2.5 text-sm font-medium text-[#DC2626] dark:text-[#EF4444] hover:bg-[#FEF2F2] dark:hover:bg-[#EF4444]/10 disabled:opacity-60 inline-flex items-center justify-center gap-2"
                        >
                          <XCircle className="h-4 w-4" />
                          {t('driver.failBtn')}
                        </button>
                      </div>
                    )}

                    {selectedRoute.status === 'in_progress' &&
                      isPending &&
                      !isCurrent &&
                      expandedStopId !== stop.id && (
                        <button
                          type="button"
                          onClick={() => setExpandedStopId(stop.id)}
                          className="min-h-[44px] w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
                        >
                          {t('driver.showActions')}
                        </button>
                      )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {failTarget && (
        <div className="fixed inset-0 z-50 bg-[#0D1110]/50 dark:bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-5 space-y-4">
            <h2 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
              {t('driver.failConfirmTitle')}
            </h2>
            <p className="text-sm text-[#52605B] dark:text-[#94A39E]">
              {t('driver.failConfirmText', { name: failTarget.customer_name })}
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setFailTarget(null)}
                className="min-h-[44px] rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-4 py-2 text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
              >
                {t('app.cancel')}
              </button>
              <button
                type="button"
                disabled={busyId === `stop-${failTarget.id}`}
                onClick={() => handleUpdateStop(failTarget, 'failed')}
                className="min-h-[44px] rounded-md bg-[#DC2626] dark:bg-[#EF4444] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C] dark:hover:bg-[#DC2626] disabled:opacity-60"
              >
                {t('app.confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
