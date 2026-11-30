export const themeStorageKey = 'smk-wayfinding-theme'
export const colorStyleStorageKey = 'smk-wayfinding-color-style'
export const colorStyleOptions = [
  { value: 'magenta-green', label: 'app.paletteMagentaGreen' },
  { value: 'blue-orange', label: 'app.paletteBlueOrange' },
  { value: 'purple-yellow', label: 'app.palettePurpleYellow' },
  { value: 'red-teal', label: 'app.paletteRedTeal' }
]

export function getInitialTheme() {
  const savedTheme = localStorage.getItem(themeStorageKey)
  if (savedTheme === 'light' || savedTheme === 'dark') return savedTheme

  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function getInitialColorStyle() {
  const savedColorStyle = localStorage.getItem(colorStyleStorageKey)
  return colorStyleOptions.some(({ value }) => value === savedColorStyle)
    ? savedColorStyle
    : colorStyleOptions[0].value
}

export function setTheme(theme) {
  if (theme !== 'light' && theme !== 'dark') {
    throw new RangeError(`Unsupported theme: ${theme}`)
  }

  document.documentElement.dataset.theme = theme
  localStorage.setItem(themeStorageKey, theme)
}

export function setColorStyle(colorStyle) {
  if (!colorStyleOptions.some(({ value }) => value === colorStyle)) {
    throw new RangeError(`Unsupported color style: ${colorStyle}`)
  }

  document.documentElement.dataset.palette = colorStyle
  localStorage.setItem(colorStyleStorageKey, colorStyle)
}
