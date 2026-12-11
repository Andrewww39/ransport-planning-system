import re

_KEYBOARD_ROWS = (
    "qwertyuiop",
    "asdfghjkl",
    "zxcvbnm",
    "йцукенгшщзхї",
    "фівапролджє",
    "ячсмитьбю",
)

_VOWELS = set("aeiouyаеєиіїоуюяыэё")
_ALPHA_SEQUENCES = (
    "abcdefghijklmnopqrstuvwxyz",
    "абвгґдеєжзиіїйклмнопрстуфхцчшщьюя",
)

_VEHICLE_MODEL_ALLOWED_RE = re.compile(r"^[A-Za-zА-Яа-яІіЇїЄєҐґ0-9\s\-./'+]+$")
_PLATE_ALLOWED_RE = re.compile(r"^[A-Za-zА-Яа-яІіЇїЄєҐґ0-9\s\-]+$")
_REPEATED_CHAR_RE = re.compile(r"(.)\1{3,}", re.IGNORECASE)
_REPEATED_PATTERN_RE = re.compile(r"(.{2,3})\1{2,}", re.IGNORECASE)


def normalize_spaces(value: str) -> str:
    return re.sub(r"\s+", " ", value.strip())


def _has_keyboard_sequence(text: str, min_len: int = 4) -> bool:
    lower = text.lower()
    for row in _KEYBOARD_ROWS:
        for seq in (row, row[::-1]):
            for i in range(len(seq) - min_len + 1):
                if seq[i : i + min_len] in lower:
                    return True
    return False


def _has_alpha_sequence(text: str, min_len: int = 5) -> bool:
    lower = text.lower()
    for alpha in _ALPHA_SEQUENCES:
        for seq in (alpha, alpha[::-1]):
            for i in range(len(seq) - min_len + 1):
                if seq[i : i + min_len] in lower:
                    return True
    return False


def _has_gibberish_word(text: str) -> bool:
    for token in re.findall(r"[A-Za-zА-Яа-яІіЇїЄєҐґ]+", text):
        if len(token) < 5:
            continue
        lower = token.lower()
        if not any(ch in _VOWELS for ch in lower):
            return True
        cons_run = 0
        for ch in lower:
            if ch in _VOWELS:
                cons_run = 0
            else:
                cons_run += 1
                if cons_run >= 5:
                    return True
    return False


def validate_vehicle_model(value: str) -> str:
    text = normalize_spaces(value)
    if not text:
        raise ValueError("Вкажіть марку та модель транспортного засобу")
    if len(text) < 3 or len(text) > 100:
        raise ValueError("Назва марки та моделі має містити від 3 до 100 символів")
    if not _VEHICLE_MODEL_ALLOWED_RE.match(text):
        raise ValueError("Назва марки та моделі містить недопустимі символи")
    if not text[0].isalpha():
        raise ValueError("Назва марки та моделі повинна починатися з літери")
    if sum(ch.isalpha() for ch in text) < 3:
        raise ValueError("Назва марки та моделі повинна містити щонайменше 3 літери")
    if (
        _REPEATED_CHAR_RE.search(text)
        or _REPEATED_PATTERN_RE.search(text)
        or _has_keyboard_sequence(text)
        or _has_alpha_sequence(text)
        or _has_gibberish_word(text)
    ):
        raise ValueError(
            "Вкажіть коректну марку та модель транспортного засобу без довільного набору символів"
        )
    return text


def validate_plate_number(value: str) -> str:
    text = normalize_spaces(value)
    if not text:
        raise ValueError("Вкажіть державний номер транспортного засобу")
    if not _PLATE_ALLOWED_RE.match(text):
        raise ValueError("Державний номер може містити лише літери, цифри, пробіли та дефіс")
    alnum = [ch for ch in text if ch.isalnum()]
    if len(alnum) < 4 or len(alnum) > 16:
        raise ValueError("Державний номер повинен містити від 4 до 16 літер і цифр")
    if not any(ch.isalpha() for ch in alnum) or not any(ch.isdigit() for ch in alnum):
        raise ValueError("Державний номер повинен містити щонайменше одну літеру та одну цифру")
    if len({ch.lower() for ch in alnum}) <= 1 or _has_keyboard_sequence(text):
        raise ValueError("Вкажіть коректний державний номер транспортного засобу")
    return text


def validate_meaningful_text(
    value: str,
    *,
    min_len: int,
    max_len: int,
    min_letters: int,
    label_uk: str,
    short_error: str | None = None,
) -> str:
    text = normalize_spaces(value)
    if not text or len(text) < min_len:
        raise ValueError(
            short_error or f"Поле «{label_uk}» має містити щонайменше {min_len} символи"
        )
    if len(text) > max_len:
        raise ValueError(f"Поле «{label_uk}» не може перевищувати {max_len} символів")
    if sum(ch.isalpha() for ch in text) < min_letters:
        raise ValueError(f"Поле «{label_uk}» має містити щонайменше {min_letters} літери")
    if (
        _REPEATED_CHAR_RE.search(text)
        or _REPEATED_PATTERN_RE.search(text)
        or _has_keyboard_sequence(text)
    ):
        raise ValueError(f"Поле «{label_uk}» містить некоректний або повторюваний набір символів")
    return text
