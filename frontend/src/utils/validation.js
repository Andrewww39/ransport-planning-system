const KEYBOARD_ROWS = [
  'qwertyuiop',
  'asdfghjkl',
  'zxcvbnm',
  'йцукенгшщзхї',
  'фівапролджє',
  'ячсмитьбю',
];

const VOWELS = new Set('aeiouyаеєиіїоуюяыэё'.split(''));
const ALPHA_SEQUENCES = [
  'abcdefghijklmnopqrstuvwxyz',
  'абвгґдеєжзиіїйклмнопрстуфхцчшщьюя',
];

const VEHICLE_MODEL_ALLOWED_RE = /^[A-Za-zА-Яа-яІіЇїЄєҐґ0-9\s\-./'+]+$/;
const PLATE_ALLOWED_RE = /^[A-Za-zА-Яа-яІіЇїЄєҐґ0-9\s\-]+$/;
const REPEATED_CHAR_RE = /(.)\1{3,}/i;
const REPEATED_PATTERN_RE = /(.{2,3})\1{2,}/i;
const FIRST_LETTER_RE = /^[A-Za-zА-Яа-яІіЇїЄєҐґ]/;
const LETTER_RE = /[A-Za-zА-Яа-яІіЇїЄєҐґ]/g;
const DIGIT_RE = /\d/;

export function normalizeSpaces(value) {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

function hasKeyboardSequence(text, minLen = 4) {
  const lower = text.toLowerCase();
  for (const row of KEYBOARD_ROWS) {
    const rev = row.split('').reverse().join('');
    for (const seq of [row, rev]) {
      for (let i = 0; i <= seq.length - minLen; i += 1) {
        if (lower.includes(seq.slice(i, i + minLen))) {
          return true;
        }
      }
    }
  }
  return false;
}

function hasAlphaSequence(text, minLen = 5) {
  const lower = text.toLowerCase();
  for (const alpha of ALPHA_SEQUENCES) {
    const rev = alpha.split('').reverse().join('');
    for (const seq of [alpha, rev]) {
      for (let i = 0; i <= seq.length - minLen; i += 1) {
        if (lower.includes(seq.slice(i, i + minLen))) {
          return true;
        }
      }
    }
  }
  return false;
}

function hasGibberishWord(text) {
  const tokens = text.match(/[A-Za-zА-Яа-яІіЇїЄєҐґ]+/g) || [];
  for (const token of tokens) {
    if (token.length < 5) continue;
    const lower = token.toLowerCase();
    let hasVowel = false;
    let consRun = 0;
    for (const ch of lower) {
      if (VOWELS.has(ch)) {
        hasVowel = true;
        consRun = 0;
      } else {
        consRun += 1;
        if (consRun >= 5) return true;
      }
    }
    if (!hasVowel) return true;
  }
  return false;
}

export function validateVehicleModel(value) {
  const text = normalizeSpaces(value);
  if (!text) return 'Вкажіть марку та модель транспортного засобу';
  if (text.length < 3 || text.length > 100) {
    return 'Назва марки та моделі має містити від 3 до 100 символів';
  }
  if (!VEHICLE_MODEL_ALLOWED_RE.test(text)) {
    return 'Назва марки та моделі містить недопустимі символи';
  }
  if (!FIRST_LETTER_RE.test(text)) {
    return 'Назва марки та моделі повинна починатися з літери';
  }
  const lettersCount = (text.match(LETTER_RE) || []).length;
  if (lettersCount < 3) {
    return 'Назва марки та моделі повинна містити щонайменше 3 літери';
  }
  if (
    REPEATED_CHAR_RE.test(text) ||
    REPEATED_PATTERN_RE.test(text) ||
    hasKeyboardSequence(text) ||
    hasAlphaSequence(text) ||
    hasGibberishWord(text)
  ) {
    return 'Вкажіть коректну марку та модель транспортного засобу без довільного набору символів';
  }
  return '';
}

export function validatePlateNumber(value) {
  const text = normalizeSpaces(value);
  if (!text) return 'Вкажіть державний номер транспортного засобу';
  if (!PLATE_ALLOWED_RE.test(text)) {
    return 'Державний номер може містити лише літери, цифри, пробіли та дефіс';
  }
  const alnum = text.match(/[A-Za-zА-Яа-яІіЇїЄєҐґ0-9]/g) || [];
  if (alnum.length < 4 || alnum.length > 16) {
    return 'Державний номер повинен містити від 4 до 16 літер і цифр';
  }
  const alnumStr = alnum.join('');
  if (!(alnumStr.match(LETTER_RE) || []).length || !DIGIT_RE.test(alnumStr)) {
    return 'Державний номер повинен містити щонайменше одну літеру та одну цифру';
  }
  const uniqueChars = new Set(alnumStr.toLowerCase().split(''));
  if (uniqueChars.size <= 1 || hasKeyboardSequence(text)) {
    return 'Вкажіть коректний державний номер транспортного засобу';
  }
  return '';
}
