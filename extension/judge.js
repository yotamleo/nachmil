// 'dark' = dark artwork on a transparent background: it would vanish on a dark page.
// Input: RGBA bytes of the picture, scaled down.
function judgePixels(d) {
  let clear = 0, dark = 0;
  const all = d.length / 4;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 40) clear++;
    else if (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2] < 90) dark++;
  }
  return clear / all > 0.15 && clear < all && dark / (all - clear) > 0.6 ? 'dark' : false;
}
