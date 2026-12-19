/**
 * Email Normalization and Validation Utility
 *
 * Designed to accept ANY legitimate, short, uncommon, custom-domain, or international email
 * while cleanly stripping invisible RTL/LTR directional marks and whitespace from mobile keyboards:
 * - Strips zero-width & directional Unicode marks (ZWNJ, LRM, RLM, BOM, NBSP).
 * - Converts Eastern Arabic / Persian numerals and full-width @ / . symbols.
 * - Trims whitespace and normalizes to lowercase.
 * - Allows short local parts (e.g. a@b.co, smai@gmail.com), +, _, -, subdomains, and any TLD.
 */

export interface EmailValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

const INVISIBLE_UNICODE_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\u061C\uFEFF]/g;

export function normalizeAndValidateEmail(rawEmail: string): EmailValidationResult {
  if (!rawEmail || typeof rawEmail !== 'string') {
    return {
      valid: false,
      normalized: '',
      error: 'تکایە ناونیشانی ئیمەیڵەکەت بنووسە.'
    };
  }

  let normalized = rawEmail
    .replace(INVISIBLE_UNICODE_REGEX, '')
    .replace(/\u00A0/g, ' ')
    .replaceAll('＠', '@')
    .replaceAll('．', '.')
    .replaceAll('。', '.');

  const arabicNumerals = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  const persianNumerals = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  for (let i = 0; i < 10; i++) {
    normalized = normalized.replaceAll(arabicNumerals[i], String(i));
    normalized = normalized.replaceAll(persianNumerals[i], String(i));
  }

  normalized = normalized.trim().toLowerCase();

  if (!normalized) {
    return {
      valid: false,
      normalized: '',
      error: 'تکایە ناونیشانی ئیمەیڵەکەت بنووسە.'
    };
  }

  if (/\s/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'ئیمەیڵ نابێت بۆشایی (Space) تێدابێت.'
    };
  }

  const atParts = normalized.split('@');
  if (atParts.length !== 2) {
    return {
      valid: false,
      normalized,
      error: 'تکایە ئیمەیڵێکی دروست بنووسە (دەبێت یەک هێمای @ تێدابێت).'
    };
  }

  const [localPart, domainPart] = atParts;

  if (!localPart || localPart.length > 64) {
    return {
      valid: false,
      normalized,
      error: 'بەشی پێش @ لە ئیمەیڵەکەدا نادروستە.'
    };
  }

  if (localPart.startsWith('.') || localPart.endsWith('.') || localPart.includes('..')) {
    return {
      valid: false,
      normalized,
      error: 'تکایە ئیمەیڵێکی دروست بنووسە (خاڵی دووبارە یان لە سەرەتا/کۆتایی نادروستە).'
    };
  }

  if (!domainPart || domainPart.length > 253 || !domainPart.includes('.')) {
    return {
      valid: false,
      normalized,
      error: 'دۆمەینی ئیمەیڵەکە نادروستە (نموونە: name@gmail.com).'
    };
  }

  const domainLabels = domainPart.split('.');
  if (
    domainLabels.some(
      (label) =>
        !label ||
        label.length > 63 ||
        label.startsWith('-') ||
        label.endsWith('-') ||
        /[<>()[\]\\,;:\s@"]/.test(label)
    )
  ) {
    return {
      valid: false,
      normalized,
      error: 'دۆمەینی ئیمەیڵەکە نادروستە (نموونە: name@gmail.com).'
    };
  }

  const tld = domainLabels[domainLabels.length - 1];
  if (!tld || /^\d+$/.test(tld)) {
    return {
      valid: false,
      normalized,
      error: 'کۆتایی دۆمەینی ئیمەیڵەکە نادروستە (نموونە: .com یان .iq).'
    };
  }

  return {
    valid: true,
    normalized
  };
}
