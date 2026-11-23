/** 章節對應的 Material Design Icons */
const ICONS: Record<string, string> = {
  '01': 'mdi-numeric',
  '02': 'mdi-flash',
  '03': 'mdi-chip',
  '04': 'mdi-language-c',
  '05': 'mdi-code-brackets',
  '06': 'mdi-hammer-wrench',
  '07': 'mdi-power',
  '08': 'mdi-led-on',
  '09': 'mdi-alarm-light',
  '10': 'mdi-transfer',
  '11': 'mdi-swap-horizontal',
  '12': 'mdi-timer-cog',
  '13': 'mdi-linux',
  '14': 'mdi-layers-triple',
  '15': 'mdi-battery-high',
  '16': 'mdi-wifi',
  '17': 'mdi-bug',
  '18': 'mdi-test-tube',
  '19': 'mdi-shield-lock',
  '20': 'mdi-car',
  '21': 'mdi-trending-up',
  '22': 'mdi-head-question',
  '23': 'mdi-map-marker-path',
}

export function chapterIcon(slug: string): string {
  return ICONS[slug.slice(0, 2)] ?? 'mdi-book-alphabet'
}

export function chapterLabel(order: number | null): string {
  return order == null ? '附錄' : String(order).padStart(2, '0')
}
