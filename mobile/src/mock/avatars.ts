// Stand-in BGG avatars for the mock data: small square pictures, like the 128 px
// WebP files the server will keep in /avatars/. Real ones come from BGG; these are
// drawn here so the mockup needs no image files. Users left out have no avatar
// (on BGG, avatarlink "N/A") and show their initial instead.

function picture(from: string, to: string, emoji: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>` +
    `<rect width="128" height="128" fill="url(#g)"/>` +
    `<text x="64" y="70" font-size="72" text-anchor="middle" dominant-baseline="middle">${emoji}</text>` +
    `</svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

/** Users.id → avatar URL. */
export const avatars: Record<number, string> = {
  7: picture('#ffd54f', '#ff8f00', '🐺'), // Todd (you)
  3: picture('#90caf9', '#3949ab', '🎲'), // Bob Archer
  18: picture('#a5d6a7', '#2e7d32', '🦉'), // Wren
  24: picture('#f8bbd0', '#ad1457', '🌸'), // Juniper
}
