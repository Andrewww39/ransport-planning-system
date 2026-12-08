import pytest

from app.core import maps


def test_fallback_matrix_properties():
    coords = [
        (50.3958, 30.5625),
        (50.4501, 30.5234),
        (50.5204, 30.8077),
    ]
    mat = maps.fallback_matrix(coords)
    assert mat["source"] == "haversine"

    dist = mat["distances_km"]
    dur = mat["durations_min"]
    assert len(dist) == 3 and len(dur) == 3

    for i in range(3):
        assert dist[i][i] == 0.0
        assert dur[i][i] == 0.0
        for j in range(3):
            assert dist[i][j] == dist[j][i]
            assert dur[i][j] == dur[j][i]

    expected_d = round(maps.haversine_km(*coords[0], *coords[1]) * 1.25, 3)
    expected_t = round((expected_d / maps.AVG_SPEED_KMH) * 60.0, 2)
    assert maps.ROAD_FACTOR == 1.25
    assert dist[0][1] == pytest.approx(expected_d, abs=1e-6)
    assert dur[0][1] == pytest.approx(expected_t, abs=1e-6)


def test_get_distance_matrix_uses_haversine_on_osrm_failure():
    coords = [(50.3958, 30.5625), (50.5019, 30.4986)]
    result = maps.get_distance_matrix(coords)
    assert result["source"] == "haversine"
    assert result["distances_km"][0][0] == 0.0
    assert result["distances_km"][0][1] > 0.0
