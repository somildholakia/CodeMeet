// Only preserve destinations that are protected routes owned by this SPA.
const paths = /^\/(?:meeting\/[a-z0-9-]{1,64}|dashboard(?:\/(?:meetings|profile))?)$/i;
export function safeReturnTo(value) {
  if (typeof value !== 'string' || value.length > 512 || /[\\\u0000-\u001F\u007F]/.test(value)) return null;
  try {
    const url = new URL(value, 'https://codemeet.internal');
    return value.startsWith('/') && !value.startsWith('//') && paths.test(value.split(/[?#]/, 1)[0]) &&
      url.origin === 'https://codemeet.internal' && paths.test(url.pathname)
      ? url.pathname + url.search + url.hash : null;
  } catch {
    return null;
  }
}
