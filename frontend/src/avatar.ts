// Детерминированный цвет аватара по имени (как в Linear/Notion) — живее в списках.
const PALETTE: [string, string][] = [
  ['#dbeafe', '#1d4ed8'], ['#dcfce7', '#166534'], ['#fef3c7', '#92400e'],
  ['#fce7f3', '#be185d'], ['#ede9fe', '#6d28d9'], ['#e0e7ff', '#4338ca'],
  ['#ccfbf1', '#0f766e'], ['#ffe4e6', '#be123c'], ['#cffafe', '#0e7490'],
]

export function avatarColor(name: string): { background: string; color: string } {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  const [background, color] = PALETTE[h % PALETTE.length]
  return { background, color }
}
