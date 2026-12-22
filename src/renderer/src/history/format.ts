const time = (d: Date): string => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

export const day = (iso: string): string =>
  new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' })

// "Today, 09:42", "Yesterday, 18:10", "12 Dec, 21:03".
export function when(iso: string, now = new Date()): string {
  const d = new Date(iso)
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  const name =
    d.toDateString() === now.toDateString()
      ? 'Today'
      : d.toDateString() === yesterday.toDateString()
        ? 'Yesterday'
        : day(iso)
  return `${name}, ${time(d)}`
}
