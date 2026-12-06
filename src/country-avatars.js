const images = import.meta.glob('./assets/country-avatars/*.webp', { eager: true, import: 'default', query: '?url' })

export const countryAvatarImage = (country) => images[`./assets/country-avatars/${country}.webp`]
export const countryAvatarPresets = (country) => countryAvatarImage(country) ? [1, 2] : []
