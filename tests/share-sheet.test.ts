// Partage robuste (ordre des replis) et règles de la page « Ce que disent mes proches ».
import { afterEach, describe, expect, it, vi } from 'vitest';
import { shareLink } from '../src/lib/share';
import { prochesWithAnswers, sheetPages, shortQuote } from '../src/components/Sheet';
import { siteUrl, PUBLIC_SITE_URL } from '../src/lib/config';
import { emptyState } from '../src/lib/store';

const URL_ = 'https://ikigai-me.vercel.app/';
const nav = navigator as unknown as Record<string, unknown>;
function setNav(share?: unknown, clipboard?: unknown) {
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
  Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });
  Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
}
afterEach(() => { vi.restoreAllMocks(); setNav(undefined, undefined); });

describe('shareLink', () => {
  it('1. utilise navigator.share quand il existe', async () => {
    const share = vi.fn(async () => {});
    setNav(share, { writeText: vi.fn() });
    expect(await shareLink({ url: URL_ })).toBe('shared');
    expect(share).toHaveBeenCalledWith({ url: URL_ });
  });
  it('fermer la feuille de partage ne déclenche pas de copie', async () => {
    const writeText = vi.fn();
    setNav(vi.fn(async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); }), { writeText });
    expect(await shareLink({ url: URL_ })).toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
  });
  it('2. share refusé (NotAllowedError) → presse-papiers', async () => {
    const writeText = vi.fn(async () => {});
    setNav(vi.fn(async () => { throw Object.assign(new Error('x'), { name: 'NotAllowedError' }); }), { writeText });
    expect(await shareLink({ url: URL_ })).toBe('copied');
    expect(writeText).toHaveBeenCalledWith(URL_);
  });
  it('3. presse-papiers refusé → execCommand("copy")', async () => {
    setNav(undefined, { writeText: vi.fn(async () => { throw new Error('denied'); }) });
    const exec = vi.fn(() => true);
    (document as unknown as { execCommand: unknown }).execCommand = exec;
    expect(await shareLink({ url: URL_ })).toBe('copied');
    expect(exec).toHaveBeenCalledWith('copy');
    expect(document.querySelector('textarea')).toBeNull(); // champ temporaire retiré
  });
  it('4. tout échoue → lien à afficher', async () => {
    setNav(undefined, undefined);
    (document as unknown as { execCommand: unknown }).execCommand = vi.fn(() => { throw new Error('no'); });
    expect(await shareLink({ url: URL_ })).toBe('manual');
  });
  it('native:false saute la feuille de partage', async () => {
    const share = vi.fn(async () => {});
    setNav(share, { writeText: vi.fn(async () => {}) });
    expect(await shareLink({ url: URL_ }, { native: false })).toBe('copied');
    expect(share).not.toHaveBeenCalled();
  });
  void nav;
});

describe('config', () => {
  it('le lien partagé est l’URL publique configurée', () => {
    expect(PUBLIC_SITE_URL).toBe('https://ikigai-me.vercel.app');
    expect(siteUrl()).toBe('https://ikigai-me.vercel.app/');
  });
});

describe('fiche : Ce que disent mes proches', () => {
  const p = (ref: string, answers: Record<string, string>, from = '') => ({ ref, from, answers, at: 0 });
  it('pas de 2e page sans réponse reçue', () => {
    const s = emptyState();
    expect(sheetPages(s)).toBe(1);
    s.entourage = { 'ent-1': 'mes notes perso' }; // les notes personnelles ne créent pas la page
    expect(sheetPages(s)).toBe(1);
    s.proches = [p('a', { 'ent-1': '   ' })]; // réponse vide
    expect(sheetPages(s)).toBe(1);
    s.proches = [p('b', { 'ent-2': 'Quand tu filmes' }, 'Awa')];
    expect(sheetPages(s)).toBe(2);
  });
  it('les réponses retirées (absentes de state.proches) disparaissent', () => {
    const list = [p('a', { 'ent-1': 'un' }), p('b', { 'ent-1': 'deux' })];
    expect(prochesWithAnswers(list.filter((x) => x.ref !== 'a')).map((x) => x.ref)).toEqual(['b']);
  });
  it('citations courtes, coupées au mot', () => {
    expect(shortQuote('court', 50)).toBe('court');
    const q = shortQuote('Une réponse assez longue pour être coupée proprement au bon endroit', 30);
    expect(q.length).toBeLessThanOrEqual(30);
    expect(q.endsWith('…')).toBe(true);
    expect(q).not.toMatch(/\s…$/);
  });
});

describe('fiche : pagination des réponses des proches', () => {
  // Hauteurs synthétiques : titre 20, citation 60 ; colonne de 200.
  const items = (n: number, groups = 1) => Array.from({ length: groups }, (_, g) => [{ kind: 'head' as const, g, h: 20 }, ...Array.from({ length: n }, () => ({ kind: 'quote' as const, g, h: 60 }))]).flat();
  it('12 réponses à une question : toutes présentes, aucune retirée', async () => {
    const { paginateQuotes } = await import('../src/components/Sheet');
    const it12 = items(12);
    const pages = paginateQuotes(it12, 200);
    const all = pages.flatMap((p) => p.items);
    expect(all).toEqual(it12.map((_, i) => i));
    expect(pages.length).toBeGreaterThan(1);
    expect(pages[1].repeat).toEqual([0]); // titre répété sur la page suivante
  });
  it('aucune colonne ne déborde', async () => {
    const { paginateQuotes } = await import('../src/components/Sheet');
    const it = items(7, 3);
    for (const p of paginateQuotes(it, 200)) {
      // simulation : remplissage de 2 colonnes
      let col = 0, used = p.repeat.length ? 20 : 0;
      for (const i of p.items) { if (used + it[i].h > 200) { col++; used = 0; } used += it[i].h; }
      expect(col).toBeLessThan(2);
    }
  });
  it('un titre n’est jamais seul en bas de colonne', async () => {
    const { paginateQuotes } = await import('../src/components/Sheet');
    const it = [{ kind: 'head' as const, g: 0, h: 20 }, { kind: 'quote' as const, g: 0, h: 160 }, { kind: 'head' as const, g: 1, h: 20 }, { kind: 'quote' as const, g: 1, h: 60 }];
    const [p] = paginateQuotes(it, 200, 2);
    expect(p.items).toEqual([0, 1, 2, 3]); // le titre 1 part en colonne 2 avec sa citation
  });
  it('les réponses longues ne sont plus raccourcies', async () => {
    const { groupsOf } = await import('../src/components/Sheet');
    const long = 'mot '.repeat(150).trim();
    const g = groupsOf([{ ref: 'a', from: 'Awa', at: 0, answers: { 'ent-1': long } }]);
    expect(g[0].quotes[0].text).toBe(long);
  });
});
