const hanCharacters = /\p{Script=Han}/u

export function matchesDisplayLanguage(text, locale) {
  return typeof text === 'string' && Boolean(text.trim()) &&
    (/^(zh|ja|yue)(-|$)/i.test(locale) || !hanCharacters.test(text))
}

export function displayLanguagePack(messages, locale) {
  return Object.fromEntries(Object.entries(messages).filter(([, text]) => matchesDisplayLanguage(text, locale)))
}
