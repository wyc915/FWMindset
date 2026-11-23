/** 章節對應的 Material Design Icons */
const ICONS: Record<string, string> = {
  '01': 'mdi-numeric',
  '02': 'mdi-flash',
  '03': 'mdi-chip',
  '04': 'mdi-language-c',
  '05': 'mdi-alert-octagon',
  '06': 'mdi-code-brackets',
  '07': 'mdi-hammer-wrench',
  '08': 'mdi-console',
  '09': 'mdi-power',
  '10': 'mdi-led-on',
  '11': 'mdi-lightbulb-on',
  '12': 'mdi-alarm-light',
  '13': 'mdi-transfer',
  '14': 'mdi-swap-horizontal',
  '15': 'mdi-chart-bell-curve',
  '16': 'mdi-timer-cog',
  '17': 'mdi-cpu-64-bit',
  '18': 'mdi-layers-triple',
  '19': 'mdi-linux',
  '20': 'mdi-server',
  '21': 'mdi-battery-high',
  '22': 'mdi-wifi',
  '23': 'mdi-bug',
  '24': 'mdi-test-tube',
  '25': 'mdi-factory',
  '26': 'mdi-shield-lock',
  '27': 'mdi-car',
  '28': 'mdi-trending-up',
  '29': 'mdi-head-question',
  '30': 'mdi-map-marker-path',
}

export function chapterIcon(slug: string): string {
  return ICONS[slug.slice(0, 2)] ?? 'mdi-book-alphabet'
}

export function chapterLabel(order: number | null): string {
  return order == null ? '附錄' : String(order).padStart(2, '0')
}
