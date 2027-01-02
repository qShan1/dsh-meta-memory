// 主题强调色对比度读数辅助；外观方案卡片与本地命名方案入口已移除，只保留设置页正在使用的色值/对比度计算。

/** WCAG 相对亮度与对比度。读数使用当前主题的实际卡片背景，并保留无效值的安全回退。 */
function colorLuminance(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? ''))
  if (!m) return null
  const rgb = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255)
  const lin = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
}

function contrastRatio(foreground, background = '#ffffff') {
  const fg = colorLuminance(foreground)
  const bg = colorLuminance(background)
  if (fg === null || bg === null) return 1
  return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)
}

/** 预设卡同时展示深浅背景下的保守值。 */
function swatchContrast(hex) {
  return Math.min(contrastRatio(hex, '#151922'), contrastRatio(hex, '#ffffff'))
}

const ACCENT_HEX = Object.freeze({
  light: { theme: '#53657d', mist: '#3b82f6', violet: '#5d6476', amber: '#826c4c', teal: '#0f8f80', rose: '#d4466f' },
  dark: { theme: '#7c93ff', mist: '#7fb3ff', violet: '#a79bff', amber: '#e4b25c', teal: '#3ec8b4', rose: '#f27fa3' },
})

function currentContrastTheme(theme) {
  if (theme === 'dark' || theme === 'light') return theme
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  } catch { return 'light' }
}

function accentHexForContrast(accent, custom, theme) {
  if (accent === 'custom' && /^#[0-9a-f]{6}$/i.test(String(custom ?? ''))) return String(custom).toLowerCase()
  return ACCENT_HEX[theme]?.[accent] ?? ACCENT_HEX[theme]?.theme ?? '#53657d'
}
