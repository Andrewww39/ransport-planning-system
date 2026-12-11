import csv
from pathlib import Path

import pytest

from app.core.validators import (
    normalize_spaces,
    validate_meaningful_text,
    validate_plate_number,
    validate_vehicle_model,
)

ROOT_DIR = Path(__file__).resolve().parents[3]


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("  Mercedes-Benz   Sprinter 316 ", "Mercedes-Benz Sprinter 316"),
        ("Iveco Daily 70C18", "Iveco Daily 70C18"),
        ("MAN TGL 12.250", "MAN TGL 12.250"),
        ("DAF LF 260", "DAF LF 260"),
        ("Ford Transit 350L", "Ford Transit 350L"),
        ("Renault Master L3H2", "Renault Master L3H2"),
        ("Volvo FL 250", "Volvo FL 250"),
        ("ГАЗель Next", "ГАЗель Next"),
        ("Ford Transit Dup", "Ford Transit Dup"),
    ],
)
def test_vehicle_model_accepts_realistic_names(raw, expected):
    assert validate_vehicle_model(raw) == expected


@pytest.mark.parametrize(
    "bad_model",
    [
        "",
        "ab",
        "aaaa",
        "1111",
        "123456",
        "---",
        "123 Sprinter",
        "asdfghjkl",
        "qwertyuiop",
        "йцукенгшщ",
        "bcdfghjkl",
        "asdasdasd",
        "Ford ###",
        "abcde test",
    ],
)
def test_vehicle_model_rejects_gibberish_and_invalid(bad_model):
    with pytest.raises(ValueError):
        validate_vehicle_model(bad_model)


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("  АА   1122 ВВ ", "АА 1122 ВВ"),
        ("КА 9999 ЕХ", "КА 9999 ЕХ"),
        ("AI-5712-KA", "AI-5712-KA"),
        ("AA12", "AA12"),
    ],
)
def test_plate_number_accepts_valid_plates(raw, expected):
    assert validate_plate_number(raw) == expected


@pytest.mark.parametrize(
    "bad_plate",
    [
        "",
        "АА",
        "AAAA",
        "1111",
        "12345678",
        "ABCDEFGH",
        "qwerty12",
        "АА@1234",
    ],
)
def test_plate_number_rejects_invalid_plates(bad_plate):
    with pytest.raises(ValueError):
        validate_plate_number(bad_plate)


@pytest.mark.parametrize(
    "text",
    [
        "Тест",
        "ТОВ «Альфа»",
        "Точка 1",
        "unknown address",
        "м. Київ, вул. Хрещатик, 1",
        "Новий Водій",
    ],
)
def test_meaningful_text_preserves_existing_test_inputs(text):
    assert normalize_spaces(text) == validate_meaningful_text(
        text, min_len=2, max_len=255, min_letters=2, label_uk="Тест"
    )


@pytest.mark.parametrize("bad_text", ["a", "12345", "aaaa", "asdfghjkl", "asdasdasd"])
def test_meaningful_text_rejects_spam(bad_text):
    with pytest.raises(ValueError):
        validate_meaningful_text(bad_text, min_len=2, max_len=255, min_letters=2, label_uk="Тест")


def test_all_sample_vehicle_batches_pass_validation():
    samples_dir = ROOT_DIR / "samples"
    csv_files = list(samples_dir.glob("*vehicles*.csv"))
    assert csv_files
    for path in csv_files:
        with path.open("r", encoding="utf-8") as fh:
            for row in csv.DictReader(fh):
                assert validate_plate_number(row["plate_number"])
                assert validate_vehicle_model(row["model_name"])
