const images = import.meta.glob('./assets/country-avatars/*.webp', { eager: true, import: 'default', query: '?url' })

export const countryAvatarImage = (country) => images[`./assets/country-avatars/${country}.webp`]
const countries = Object.keys(images).map((path) => path.slice(-7, -5)).sort()

export function countryAvatarGallery(preferredCountry) {
  const ordered = countries.includes(preferredCountry)
    ? [preferredCountry, ...countries.filter((country) => country !== preferredCountry)]
    : countries
  return ordered.flatMap((country) => [1, 2].map((preset) => ({ country, preset })))
}
