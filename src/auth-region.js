export function languageForCountry(country, languages) {
  if (!/^[A-Z]{2}$/.test(country)) return ''
  const regional = new Intl.Locale('und-' + country).maximize()
  const available = languages.map(({ code }) => ({ code, locale: new Intl.Locale(code) }))
  const sameLanguage = available.filter(({ locale }) => locale.language === regional.language)
  const countryMatch = sameLanguage.find(({ locale }) => locale.region === country)
  const scriptMatch = sameLanguage.find(({ locale }) => locale.maximize().script === regional.script)
  return (countryMatch ?? scriptMatch ?? sameLanguage[0] ?? available.find(({ locale }) => locale.language === 'en'))?.code ?? ''
}
