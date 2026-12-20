/**
 * Supabase Auth & PostgREST Error Normalization Utility
 * Maps actual Supabase Auth, trigger, RLS, constraint, and network failures
 * to clear Sorani Kurdish messages and structured error codes.
 */

export class AuthServiceError extends Error {
  code: string;
  constructor(message: string, code = 'unknown') {
    super(message);
    this.name = 'AuthServiceError';
    this.code = code;
  }
}

export function mapSupabaseAuthError(err: any): { message: string; code: string } {
  const rawMessage = String(err?.message || err?.error_description || err?.msg || '').toLowerCase();
  const rawCode = String(err?.code || err?.error_code || '').toLowerCase();
  const status = Number(err?.status || err?.statusCode || 0);

  if (
    rawCode === 'user_already_exists' ||
    rawCode === 'email_exists' ||
    rawMessage.includes('already registered') ||
    rawMessage.includes('already exists') ||
    (rawMessage.includes('duplicate key value violates unique constraint') && rawMessage.includes('email'))
  ) {
    return {
      code: 'email_exists',
      message: 'ئەم ئیمەیڵە پێشتر لە پلاتفۆرمەکەدا تۆمارکراوە. تکایە بچۆ ژوورەوە یان ئیمەیڵێکی تر بەکاربهێنە.'
    };
  }

  if (
    rawMessage.includes('idx_profiles_phone_number') ||
    (rawMessage.includes('duplicate key') && rawMessage.includes('phone'))
  ) {
    return {
      code: 'duplicate_phone',
      message: 'ئەم ژمارە مۆبایلە پێشتر لەسەر هەژمارێکی تر تۆمارکراوە.'
    };
  }

  if (
    rawCode === 'email_not_confirmed' ||
    rawMessage.includes('email not confirmed') ||
    rawMessage.includes('confirm your email')
  ) {
    return {
      code: 'email_confirmation_required',
      message: 'تکایە سەرەتا لینکی پشتڕاستکردنەوەی ئیمەیڵەکەت بکەرەوە کە بۆت نێردراوە، پاشان بچۆ ژوورەوە.'
    };
  }

  if (
    rawCode === 'invalid_credentials' ||
    rawMessage.includes('invalid login credentials') ||
    rawMessage.includes('invalid email or password')
  ) {
    return {
      code: 'invalid_credentials',
      message: 'ئیمەیڵ یان وشەی نهێنی نادروستە.'
    };
  }

  if (
    rawCode === 'signup_disabled' ||
    rawCode === 'email_provider_disabled' ||
    rawMessage.includes('signups not allowed') ||
    rawMessage.includes('email logins are disabled')
  ) {
    return {
      code: 'signup_disabled',
      message: 'تۆمارکردنی هەژماری نوێ لە ئێستادا ڕاگیراوە. تکایە دواتر هەوڵبدەرەوە.'
    };
  }

  if (
    rawCode === 'weak_password' ||
    rawMessage.includes('password should be at least') ||
    rawMessage.includes('password is too weak') ||
    (rawMessage.includes('password') && rawMessage.includes('characters'))
  ) {
    return {
      code: 'weak_password',
      message: 'وشەی نهێنی لاوازە یان کەمترە لە مەرجی کەمترین ژمارەی پیت (لانیکەم ٨ پیت بنووسە).'
    };
  }

  if (
    rawCode === 'email_address_invalid' ||
    (rawCode === 'validation_failed' && rawMessage.includes('email')) ||
    rawMessage.includes('unable to validate email') ||
    rawMessage.includes('invalid email') ||
    (rawMessage.includes('email address') && rawMessage.includes('invalid'))
  ) {
    return {
      code: 'invalid_email',
      message: 'ناونیشانی ئیمەیڵەکە نادروستە یان پەسەند نەکرا. تکایە ئیمەیڵێکی دروست و ڕاستەقینە بنووسە.'
    };
  }

  if (
    rawMessage.includes('database error saving new user') ||
    rawMessage.includes('database error granting user') ||
    rawCode === 'unexpected_failure'
  ) {
    return {
      code: 'database_trigger_error',
      message: 'بنکەدراوەی Supabase نەیتوانی هەژمارە نوێیەکە پاشەکەوت بکات (زۆربەی کات لەبەر ئەوەیە ئەم ژمارە مۆبایلە پێشتر بەکارهاتووە یان فەرمانی SQL trigger کێشەی هەیە).'
    };
  }

  if (
    rawCode === 'pgrst205' ||
    rawCode === '42p01' ||
    rawCode === '42501' ||
    rawMessage.includes('does not exist') ||
    rawMessage.includes('row-level security') ||
    rawMessage.includes('permission denied')
  ) {
    return {
      code: 'missing_schema_or_rls',
      message: 'خشتەکان یان سیاسەتی پاراستنی RLS لە بنکەدراوەی Supabase ئامادە نین یان ڕێگەپێدان نییە.'
    };
  }

  if (
    status === 429 ||
    rawCode === 'over_email_send_rate_limit' ||
    rawCode === 'over_request_rate_limit' ||
    rawMessage.includes('rate limit') ||
    rawMessage.includes('only request this after')
  ) {
    return {
      code: 'rate_limited',
      message: 'زۆر هەوڵدراوە لە ماوەیەکی کورتدا. تکایە کەمێک چاوەڕێ بکە و دووبارە هەوڵبدەرەوە.'
    };
  }

  if (
    rawMessage.includes('failed to fetch') ||
    rawMessage.includes('networkerror') ||
    rawMessage.includes('network request failed') ||
    (rawMessage.includes('fetch') && rawMessage.includes('error'))
  ) {
    return {
      code: 'network_error',
      message: 'پەیوەندی بە سێرڤەرەوە نەکرا. تکایە هێڵی ئینتەرنێتەکەت بپشکنە و دووبارە هەوڵبدەرەوە.'
    };
  }

  const detail = err?.message || err?.error_description || err?.msg;
  const codeTag = rawCode ? ` (${rawCode})` : '';
  return {
    code: rawCode || 'unknown',
    message: detail
      ? `هەڵەی Supabase${codeTag}: ${String(detail)}`
      : 'هەڵەیەک ڕوویدا لە پەیوەندیکردن بە سیستەمی ناسنامەوە. تکایە دووبارە هەوڵبدەرەوە.'
  };
}
