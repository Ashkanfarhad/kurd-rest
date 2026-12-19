/**
 * Iraqi Phone Number Normalization and Validation Utility
 *
 * Rules:
 * - Mobile networks: Korek (075x), Asiacell (077x), Zain (078x, 079x), Itisaluna/Kalimat (074x, 073x)
 * - Standard national format: 07XXXXXXXXX (11 digits)
 * - Standard international format: +9647XXXXXXXXX
 * - Normalization converts all common input styles (e.g. 7701234567, 0770 123 4567, +964 770 123 4567, 009647701234567)
 *   into consistent 11-digit national format (07XXXXXXXXX).
 */

export interface PhoneValidationResult {
  valid: boolean;
  normalized?: string;
  international?: string;
  error?: string;
}

export function normalizeIraqiPhoneNumber(phone: string): PhoneValidationResult {
  if (!phone || typeof phone !== 'string') {
    return {
      valid: false,
      error: 'تکایە ژمارەی مۆبایل بنووسە.'
    };
  }

  // 1. Remove spaces, hyphens, parentheses, commas, dots
  let cleaned = phone.replace(/[\s\-\(\)\,\.]/g, '').trim();

  // 2. Convert Eastern Arabic (٠-٩) and Persian (۰-۹) numerals to Western digits (0-9)
  const arabicNumerals = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  const persianNumerals = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  for (let i = 0; i < 10; i++) {
    cleaned = cleaned.replaceAll(arabicNumerals[i], String(i));
    cleaned = cleaned.replaceAll(persianNumerals[i], String(i));
  }

  // 3. Strip international prefixes: +964, 00964, 964
  if (cleaned.startsWith('+964')) {
    cleaned = cleaned.slice(4);
  } else if (cleaned.startsWith('00964')) {
    cleaned = cleaned.slice(5);
  } else if (cleaned.startsWith('964') && cleaned.length >= 12) {
    cleaned = cleaned.slice(3);
  }

  // 4. If user wrote 7XXXXXXXXX (10 digits starting with 7), prepend 0
  if (cleaned.startsWith('7') && cleaned.length === 10) {
    cleaned = '0' + cleaned;
  }

  // 5. Strict Iraqi regex: exactly 11 digits starting with 07 followed by 3-9
  const iraqiRegex = /^07[3-9]\d{8}$/;
  if (!iraqiRegex.test(cleaned)) {
    return {
      valid: false,
      error: 'تکایە ژمارەیەکی مۆبایلی عێراقی دروست بنووسە (نموونە: 0770xxxxxxx یان 0750xxxxxxx).'
    };
  }

  const international = `+964${cleaned.slice(1)}`;

  return {
    valid: true,
    normalized: cleaned,
    international
  };
}
