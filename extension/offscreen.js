async function judge(url) {
  const blob = await (await fetch(url, { credentials: 'omit', cache: 'force-cache', referrerPolicy: 'no-referrer' })).blob();
  if (!blob.type.startsWith('image/')) return false;
  let img;
  if (blob.type.includes('svg')) {
    img = new Image();
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = URL.createObjectURL(blob); });
    URL.revokeObjectURL(img.src);
  } else img = await createImageBitmap(blob); // Image.decode() can stall in a page that is never drawn
  const N = 48;
  const cx = new OffscreenCanvas(N, N).getContext('2d');
  cx.drawImage(img, 0, 0, N, N);
  return judgePixels(cx.getImageData(0, 0, N, N).data);
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg.type !== 'analyse') return;
  judge(msg.url).then(reply, () => reply(false));
  return true;
});
