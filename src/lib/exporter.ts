// Export de la fiche, entièrement côté client : html-to-image rend le DOM de la fiche
// dans un canvas, jsPDF assemble le PDF A4. Aucun service distant.
export const A4_PX = { w: 794, h: 1123 };
/** 794 px × 3,1234 ≈ 2480 px : A4 à 300 dpi (2480 × 3508). */
export const PIXEL_RATIO = 2480 / A4_PX.w;
export const OUT_PX = { w: 2480, h: 3508 };

function slug(s: string) {
  return (s || 'ikigai').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'ikigai';
}
export const fileBase = (name: string) => `fiche-ikigai-${slug(name)}`;

/** PNG de plusieurs pages : une seule image haute, pages empilées, 2160 px de large (≈ 260 dpi)
 *  pour rester sous la limite de 16,7 Mpx des canvas de Safari iOS. */
export const MULTI_PX = { w: 2160, h: Math.round((2160 * 3508) / 2480) };

/** Pages de la fiche : les enfants .sheet du conteneur (ou le nœud lui-même). */
export function pagesOf(node: HTMLElement): HTMLElement[] {
  if (node.classList.contains('sheet')) return [node];
  const pages = Array.from(node.querySelectorAll<HTMLElement>(':scope > .sheet'));
  return pages.length ? pages : [node];
}

async function render(node: HTMLElement, type: 'png' | 'jpeg', out = OUT_PX): Promise<string> {
  const { toPng, toJpeg } = await import('html-to-image');
  await document.fonts?.ready;
  const opts = {
    pixelRatio: 1,
    width: A4_PX.w,
    height: A4_PX.h,
    canvasWidth: out.w,
    canvasHeight: out.h,
    cacheBust: false,
    style: { transform: 'none', margin: '0', boxShadow: 'none' },
    backgroundColor: getComputedStyle(document.documentElement).getPropertyValue('--ik-bg').trim() || '#F4EEE4',
  };
  // Premier rendu à vide : Safari charge parfois les polices au second passage.
  const fn = type === 'png' ? toPng : (n: HTMLElement, o: typeof opts) => toJpeg(n, { ...o, quality: 0.94 });
  await fn(node, { ...opts, canvasWidth: 200, canvasHeight: 283 });
  return fn(node, opts);
}

function dataUrlToBlob(url: string): Blob {
  const [head, b64] = url.split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? 'application/octet-stream';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function download(href: string, filename: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; });
}

/** Rend la fiche en PNG : une page → A4 à 300 dpi (2480 × 3508) ; plusieurs → une image haute. */
export async function renderPng(node: HTMLElement): Promise<Blob> {
  const pages = pagesOf(node);
  if (pages.length === 1) return dataUrlToBlob(await render(pages[0], 'png'));
  const canvas = document.createElement('canvas');
  canvas.width = MULTI_PX.w;
  canvas.height = MULTI_PX.h * pages.length;
  const ctx = canvas.getContext('2d')!;
  for (let i = 0; i < pages.length; i++) {
    const img = await loadImage(await render(pages[i], 'png', MULTI_PX));
    ctx.drawImage(img, 0, i * MULTI_PX.h, MULTI_PX.w, MULTI_PX.h);
  }
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'));
  canvas.width = canvas.height = 0; // libère la mémoire (Safari)
  if (!blob) throw new Error('PNG vide');
  return blob;
}

export async function exportPng(node: HTMLElement, name: string): Promise<Blob> {
  const blob = await renderPng(node);
  const obj = URL.createObjectURL(blob);
  download(obj, `${fileBase(name)}.png`);
  setTimeout(() => URL.revokeObjectURL(obj), 4000);
  return blob;
}

export async function exportPdf(node: HTMLElement, name: string): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  pdf.setProperties({ title: `Fiche ikigai${name ? ' · ' + name : ''}`, creator: 'ikigai' });
  const pages = pagesOf(node);
  for (let i = 0; i < pages.length; i++) {
    if (i > 0) pdf.addPage('a4', 'portrait');
    pdf.addImage(await render(pages[i], 'jpeg'), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
  }
  const blob = pdf.output('blob');
  const obj = URL.createObjectURL(blob);
  download(obj, `${fileBase(name)}.pdf`);
  setTimeout(() => URL.revokeObjectURL(obj), 4000);
  return blob;
}
