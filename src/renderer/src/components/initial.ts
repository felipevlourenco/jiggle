// The letter on a tile that has no icon. Some real names start with an invisible mark (WhatsApp's U+200E),
// which charAt(0) would draw as a blank tile.
export const initialOf = (name: string): string =>
  [...name.replace(/^[\p{C}\s]+/u, '')][0]?.toUpperCase() ?? ''
