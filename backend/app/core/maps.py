import math

import httpx

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
OSRM_TABLE_URL = "https://router.project-osrm.org/table/v1/driving"
OSRM_ROUTE_URL = "https://router.project-osrm.org/route/v1/driving"
USER_AGENT = "LogiFlow-TransportPlanning/1.0 (admin@logiflow.ua)"

ROAD_FACTOR = 1.25
AVG_SPEED_KMH = 45.0
MAX_CACHE_SIZE = 1000

_geocode_cache: dict[str, dict] = {}
_matrix_cache: dict[tuple[tuple[float, float], ...], dict] = {}
_geometry_cache: dict[tuple[tuple[float, float], ...], dict] = {}


def _put_cache(cache: dict, key, value: dict) -> None:
    if len(cache) >= MAX_CACHE_SIZE:
        cache.pop(next(iter(cache)))
    cache[key] = value


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def fallback_matrix(coords: list[tuple[float, float]]) -> dict:
    n = len(coords)
    distances = [[0.0] * n for _ in range(n)]
    durations = [[0.0] * n for _ in range(n)]
    for i in range(n):
        for j in range(n):
            if i == j:
                continue
            dist = round(haversine_km(coords[i][0], coords[i][1], coords[j][0], coords[j][1]) * ROAD_FACTOR, 3)
            distances[i][j] = dist
            durations[i][j] = round((dist / AVG_SPEED_KMH) * 60.0, 2)
    return {"distances_km": distances, "durations_min": durations, "source": "haversine"}


def geocode_address(address: str) -> dict:
    query = address.strip()
    if not query:
        return {"status": "ambiguous", "latitude": None, "longitude": None, "candidates": []}

    key = query.lower()
    if key in _geocode_cache:
        return _geocode_cache[key]

    try:
        resp = httpx.get(
            NOMINATIM_URL,
            params={"q": query, "format": "json", "limit": 5},
            headers={"User-Agent": USER_AGENT, "Accept-Language": "uk"},
            timeout=8.0,
        )
        resp.raise_for_status()
        items = resp.json()
    except (httpx.HTTPError, ValueError):
        return {"status": "ambiguous", "latitude": None, "longitude": None, "candidates": []}

    if not isinstance(items, list) or not items:
        return {"status": "ambiguous", "latitude": None, "longitude": None, "candidates": []}

    candidates = []
    for item in items:
        try:
            candidates.append(
                {
                    "latitude": float(item["lat"]),
                    "longitude": float(item["lon"]),
                    "display_name": item.get("display_name", ""),
                    "importance": float(item.get("importance") or 0.0),
                }
            )
        except (KeyError, TypeError, ValueError):
            continue

    if not candidates:
        return {"status": "ambiguous", "latitude": None, "longitude": None, "candidates": []}

    first = candidates[0]
    close_cluster = all(
        haversine_km(first["latitude"], first["longitude"], c["latitude"], c["longitude"]) <= 0.5
        for c in candidates[1:]
    )
    dominant = (
        len(candidates) == 1
        or close_cluster
        or (first["importance"] - candidates[1]["importance"] >= 0.15)
    )

    if dominant:
        result = {
            "status": "ok",
            "latitude": first["latitude"],
            "longitude": first["longitude"],
            "display_name": first["display_name"],
            "candidates": candidates,
        }
    else:
        result = {
            "status": "ambiguous",
            "latitude": None,
            "longitude": None,
            "candidates": candidates,
        }

    _put_cache(_geocode_cache, key, result)
    return result


def get_distance_matrix(coords: list[tuple[float, float]]) -> dict:
    if not coords:
        return {"distances_km": [], "durations_min": [], "source": "haversine"}
    if len(coords) == 1:
        return {"distances_km": [[0.0]], "durations_min": [[0.0]], "source": "osrm"}

    key = tuple((round(lat, 5), round(lon, 5)) for lat, lon in coords)
    if key in _matrix_cache:
        return _matrix_cache[key]

    coord_str = ";".join(f"{lon},{lat}" for lat, lon in coords)
    try:
        resp = httpx.get(
            f"{OSRM_TABLE_URL}/{coord_str}",
            params={"annotations": "distance,duration"},
            headers={"User-Agent": USER_AGENT},
            timeout=10.0,
        )
        resp.raise_for_status()
        data = resp.json()
        if data.get("code") != "Ok":
            raise ValueError("OSRM error")
        raw_dist = data["distances"]
        raw_dur = data["durations"]
        n = len(coords)
        distances = [[0.0] * n for _ in range(n)]
        durations = [[0.0] * n for _ in range(n)]
        for i in range(n):
            for j in range(n):
                if i == j:
                    continue
                d_m = raw_dist[i][j]
                t_s = raw_dur[i][j]
                if d_m is None or t_s is None:
                    d_km = round(
                        haversine_km(coords[i][0], coords[i][1], coords[j][0], coords[j][1]) * ROAD_FACTOR,
                        3,
                    )
                    distances[i][j] = d_km
                    durations[i][j] = round((d_km / AVG_SPEED_KMH) * 60.0, 2)
                else:
                    distances[i][j] = round(float(d_m) / 1000.0, 3)
                    durations[i][j] = round(float(t_s) / 60.0, 2)
        result = {"distances_km": distances, "durations_min": durations, "source": "osrm"}
    except (httpx.HTTPError, KeyError, TypeError, ValueError):
        result = fallback_matrix(coords)

    _put_cache(_matrix_cache, key, result)
    return result


def get_route_geometry(coords: list[tuple[float, float]]) -> dict:
    if len(coords) < 2:
        return {
            "geometry": {
                "type": "LineString",
                "coordinates": [[lon, lat] for lat, lon in coords],
            },
            "distance_km": 0.0,
            "duration_min": 0.0,
            "source": "haversine",
        }

    key = tuple((round(lat, 5), round(lon, 5)) for lat, lon in coords)
    if key in _geometry_cache:
        return _geometry_cache[key]

    coord_str = ";".join(f"{lon},{lat}" for lat, lon in coords)
    try:
        resp = httpx.get(
            f"{OSRM_ROUTE_URL}/{coord_str}",
            params={"overview": "full", "geometries": "geojson"},
            headers={"User-Agent": USER_AGENT},
            timeout=10.0,
        )
        resp.raise_for_status()
        data = resp.json()
        if data.get("code") != "Ok" or not data.get("routes"):
            raise ValueError("OSRM route error")
        route = data["routes"][0]
        result = {
            "geometry": route["geometry"],
            "distance_km": round(float(route["distance"]) / 1000.0, 3),
            "duration_min": round(float(route["duration"]) / 60.0, 2),
            "source": "osrm",
        }
    except (httpx.HTTPError, KeyError, TypeError, ValueError):
        total_km = 0.0
        for i in range(len(coords) - 1):
            total_km += haversine_km(coords[i][0], coords[i][1], coords[i + 1][0], coords[i + 1][1]) * ROAD_FACTOR
        total_km = round(total_km, 3)
        result = {
            "geometry": {
                "type": "LineString",
                "coordinates": [[lon, lat] for lat, lon in coords],
            },
            "distance_km": total_km,
            "duration_min": round((total_km / AVG_SPEED_KMH) * 60.0, 2),
            "source": "haversine",
        }

    _put_cache(_geometry_cache, key, result)
    return result
