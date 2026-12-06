export function isNetworkError(err) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return true;
  }
  return !err?.response || err?.code === 'ERR_NETWORK';
}

function queueKey(userId) {
  return `driver_offline_queue_${userId || 'anon'}`;
}

function routesCacheKey(userId) {
  return `driver_routes_cache_${userId || 'anon'}`;
}

export function getQueue(userId) {
  try {
    const raw = localStorage.getItem(queueKey(userId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveQueue(userId, events) {
  try {
    localStorage.setItem(queueKey(userId), JSON.stringify(events));
  } catch {
    // ignore storage quota errors
  }
}

export function clearQueue(userId) {
  try {
    localStorage.removeItem(queueKey(userId));
  } catch {
    // ignore storage errors
  }
}

export function enqueueEvent(userId, event) {
  const queue = getQueue(userId);
  const entry = {
    type: event.type,
    id: event.id,
    ...(event.status ? { status: event.status } : {}),
    confirmed_at: event.confirmed_at || new Date().toISOString(),
  };

  if (entry.type === 'confirm_route') {
    const exists = queue.some((e) => e.type === 'confirm_route' && e.id === entry.id);
    if (!exists) {
      queue.push(entry);
    }
  } else if (entry.type === 'update_stop') {
    const idx = queue.findIndex((e) => e.type === 'update_stop' && e.id === entry.id);
    if (idx >= 0) {
      queue[idx] = entry;
    } else {
      queue.push(entry);
    }
  }

  saveQueue(userId, queue);
  return queue;
}

export function loadCachedRoutes(userId) {
  try {
    const raw = localStorage.getItem(routesCacheKey(userId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCachedRoutes(userId, routes) {
  try {
    localStorage.setItem(routesCacheKey(userId), JSON.stringify(routes));
  } catch {
    // ignore storage quota errors
  }
}

export function applyQueueToRoutes(routes, queue) {
  if (!Array.isArray(routes) || !Array.isArray(queue) || queue.length === 0) {
    return Array.isArray(routes) ? routes : [];
  }

  return routes.map((route) => {
    let nextStatus = route.status;
    let nextStops = route.stops || [];

    const confirmEv = queue.find(
      (e) => e.type === 'confirm_route' && e.id === route.id
    );
    if (confirmEv && nextStatus === 'approved') {
      nextStatus = 'in_progress';
    }

    let stopsChanged = false;
    nextStops = nextStops.map((stop) => {
      const stopEv = queue.find(
        (e) => e.type === 'update_stop' && e.id === stop.id
      );
      if (!stopEv) return stop;
      stopsChanged = true;
      return {
        ...stop,
        status: stopEv.status,
        confirmed_at: stopEv.confirmed_at,
      };
    });

    if (
      stopsChanged &&
      nextStops.length > 0 &&
      nextStops.every((s) => s.status === 'delivered' || s.status === 'failed')
    ) {
      nextStatus = 'completed';
    }

    if (nextStatus === route.status && !stopsChanged) {
      return route;
    }
    return {
      ...route,
      status: nextStatus,
      stops: nextStops,
    };
  });
}

export async function syncQueue(userId, apiClient) {
  const queue = getQueue(userId);
  if (queue.length === 0) {
    return { synced_count: 0, errors: [] };
  }

  const res = await apiClient.post('/driver/sync', { events: queue });
  clearQueue(userId);
  return {
    synced_count: Number(res.data?.synced_count || 0),
    errors: Array.isArray(res.data?.errors) ? res.data.errors : [],
  };
}
