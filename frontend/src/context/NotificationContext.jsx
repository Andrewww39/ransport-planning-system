import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import api, { getToken, stripTrailingSlashes } from '../api/client';
import { useAuth } from './AuthContext';

const NotificationContext = createContext(null);

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [latestEvent, setLatestEvent] = useState(null);
  const [loading, setLoading] = useState(false);
  const wsRef = useRef(null);
  const pingTimerRef = useRef(null);
  const retryTimerRef = useRef(null);
  const retryDelayRef = useRef(3000);
  const closedIntentionallyRef = useRef(false);

  const loadNotifications = useCallback(async () => {
    if (!getToken()) {
      setNotifications([]);
      return;
    }
    setLoading(true);
    try {
      const res = await api.get('/notifications/');
      setNotifications(Array.isArray(res.data) ? res.data : []);
    } catch {
      return;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) {
      closedIntentionallyRef.current = true;
      clearInterval(pingTimerRef.current);
      clearTimeout(retryTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setNotifications([]);
      setLatestEvent(null);
      return undefined;
    }

    closedIntentionallyRef.current = false;
    retryDelayRef.current = 3000;
    loadNotifications();

    const connectWs = () => {
      const token = getToken();
      if (!token || closedIntentionallyRef.current) {
        return;
      }
      const wsEnv = stripTrailingSlashes((import.meta.env.VITE_WS_URL || '').trim());
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsBase = wsEnv || `${proto}//${window.location.host}/ws`;
      const wsUrl = `${wsBase}/notifications`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'auth', token }));
        retryDelayRef.current = 3000;
        clearInterval(pingTimerRef.current);
        pingTimerRef.current = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send('ping');
          }
        }, 30000);
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data?.type === 'pong' || !data?.id) {
            return;
          }
          setNotifications((prev) => {
            if (prev.some((n) => n.id === data.id)) {
              return prev;
            }
            return [data, ...prev];
          });
          setLatestEvent(data);
        } catch {
          return;
        }
      };

      ws.onclose = (event) => {
        clearInterval(pingTimerRef.current);
        wsRef.current = null;
        if (closedIntentionallyRef.current || event.code === 1008) {
          return;
        }
        const delay = retryDelayRef.current;
        retryDelayRef.current = Math.min(delay * 2, 12000);
        retryTimerRef.current = setTimeout(connectWs, delay);
      };
    };

    connectWs();

    return () => {
      closedIntentionallyRef.current = true;
      clearInterval(pingTimerRef.current);
      clearTimeout(retryTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [user, loadNotifications]);

  const markAsRead = useCallback(async (id) => {
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return;
    }
    try {
      const res = await api.patch(`/notifications/${numericId}/read`);
      setNotifications((prev) => prev.map((n) => (n.id === numericId ? res.data : n)));
    } catch {
      return;
    }
  }, []);

  const markAllRead = useCallback(async () => {
    try {
      await api.post('/notifications/read-all');
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch {
      return;
    }
  }, []);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        latestEvent,
        unreadCount,
        loading,
        loadNotifications,
        markAsRead,
        markAllRead,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used inside NotificationProvider');
  }
  return ctx;
}
