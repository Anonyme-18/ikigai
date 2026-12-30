import { forwardRef, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CHECKLIST, DIMENSIONS, DIM_TOKEN, ENTOURAGE, SHEET_TITLES } from '../lib/content';
import { formulaSentence, fullName, placeKeys, type IkigaiState, type Proche } from '../lib/store';
import { Diagram } from './Diagram';
import { Sentence } from './Sentence';

export function dimSummary(state: IkigaiState, dimId: (typeof DIMENSIONS)[number]['id']): string {
  const keys = state.keys[dimId].filter(Boolean);
  if (keys.length) return keys.join(', ');
  const d = DIMENSIONS.find((x) => x.id === dimId)!;
  const first = d.questions.map((q) => (state.answers[q.id] ?? '').trim()).filter(Boolean).join(' · ');
  return first.length > 160 ? first.slice(0, 159).trimEnd() + '…' : first;
}

export function frDate(d = new Date()) {
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

interface Props { state: IkigaiState; rates: Parameters<typeof Diagram>[0]['rates']; date?: Date }

/** Réponses des proches reçues par le lien (celles retirées ne sont plus dans state.proches). */
export function prochesWithAnswers(proches: Proche[]): Proche[] {
  return proches.filter((p) => ENTOURAGE.some((q) => (p.answers[q.id] ?? '').trim()));
}
export const sheetPages = (state: IkigaiState) => (prochesWithAnswers(state.proches).length ? 2 : 1);

/** Fiche : une page A4, plus autant de pages « proches » que nécessaire ( de 794 × 1123 px CSS (= 210 × 297 mm à 96 dpi), exportées telles quelles.
 *  La 2e page, « Ce que disent mes proches », n'existe que si des réponses ont été reçues. */
export const Sheet = forwardRef<HTMLDivElement, Props & { onPages?: (n: number) => void }>(function Sheet({ state, rates, date, onPages }, ref) {
  const proches = useMemo(() => prochesWithAnswers(state.proches), [state.proches]);
  const [n, setN] = useState(proches.length ? 2 : 1);
  const pages = proches.length ? n : 1;
  useLayoutEffect(() => { onPages?.(pages); }, [pages, onPages]);
  return (
    <div className="sheets" ref={ref} lang="fr" data-pages={pages}>
      <MainPage state={state} rates={rates} date={date} pages={pages} />
      {proches.length > 0 && <ProchesPages state={state} proches={proches} date={date} onPages={setN} />}
    </div>
  );
});

function MainPage({ state, rates, date, pages }: Props & { pages: number }) {
  const name = fullName(state) || 'Ton prénom et ton nom';
  const showAi = state.ai.keep && !!state.ai.result;
  return (
    <div className={`sheet ${showAi ? 'sheet--ai' : ''}`}>
      <header className="sheet__head">
        <span className="label">Mon ikigai</span>
        <span className="sheet__date">{frDate(date)}</span>
      </header>
      <h2 className="sheet__name">{name}</h2>
      <hr className="sheet__rule" />
      <section className="sheet__main">
        <Diagram rates={rates} placed={placeKeys(state.keys)} variant="full" labels="short" className="sheet__diagram" />
        <dl className="sheet__dims">
          {DIMENSIONS.map((d) => (
            <div key={d.id}>
              <dt className="label" style={{ color: `var(--ik-${DIM_TOKEN[d.id]}T)` }}>{SHEET_TITLES[d.id]}</dt>
              <dd>{dimSummary(state, d.id) || '—'}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="sheet__card">
        <span className="label">Ma phrase</span>
        <p className="sheet__sentence"><Sentence formula={state.formula} /></p>
        <span className="sr-only">{formulaSentence(state.formula)}</span>
      </section>
      <section className="sheet__check">
        <span className="label">Ma validation</span>
        <ul>
          {CHECKLIST.map((c) => (
            <li key={c.id}>
              <span className={`sheet__box ${state.checklist[c.id] ? 'is-on' : ''}`} aria-hidden="true">
                {state.checklist[c.id] && <svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" /></svg>}
              </span>
              {c.label}
              <span className="sr-only">{state.checklist[c.id] ? ' : oui' : ' : pas encore'}</span>
            </li>
          ))}
        </ul>
      </section>
      {showAi && (
        <section className="sheet__ai">
          <span className="label">Insight · suggestion générée par IA</span>
          <p>{state.ai.result!.resume}</p>
          <ol>{state.ai.result!.recommandations.map((r, i) => <li key={i}>{r}</li>)}</ol>
        </section>
      )}
      <footer className="sheet__foot">
        <span className="sheet__logo">ikigai</span>
        {pages > 1 && <span>1 / {pages}</span>}
      </footer>
    </div>
  );
}

const QUOTE_COLORS = ['aime', 'bon', 'monde', 'paye'] as const;

/** Coupe au mot, avec une ellipse, pour garder des citations courtes. */
export function shortQuote(t: string, max: number): string {
  const s = t.replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const sp = cut.lastIndexOf(' ');
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:.–-]+$/, '') + '…';
}

export interface QItem { kind: 'head' | 'quote'; g: number; h: number }
/** Une page = liste d'index d'éléments, avec, pour chaque groupe repris en haut de page, son titre répété. */
export interface QPage { items: number[]; repeat: number[] }

/**
 * Répartit titres et citations sur des pages à `cols` colonnes de hauteur `colH` (remplissage
 * séquentiel, comme column-fill: auto). Un titre n'est jamais laissé seul en bas de colonne ;
 * un groupe qui continue sur une nouvelle page voit son titre répété. Rien n'est jamais retiré.
 */
export function paginateQuotes(items: QItem[], colH: number, cols = 2, headH = (g: number) => items.find((x) => x.kind === 'head' && x.g === g)?.h ?? 0): QPage[] {
  const pages: QPage[] = [];
  let page: QPage = { items: [], repeat: [] };
  let col = 0, used = 0, onPage = false;
  const newPage = (g: number | null) => {
    pages.push(page);
    page = { items: [], repeat: [] }; col = 0; used = 0; onPage = false;
    if (g !== null) { page.repeat.push(g); used = headH(g); }
  };
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    // Titre + première citation : insécables.
    const need = it.kind === 'head' && items[i + 1]?.kind === 'quote' ? it.h + items[i + 1].h : it.h;
    if (onPage && used + need > colH) {
      if (col + 1 < cols) { col++; used = 0; }
      else newPage(it.kind === 'quote' ? it.g : null);
    }
    page.items.push(i); used += it.h; onPage = true;
  }
  if (page.items.length) pages.push(page);
  return pages.length ? pages : [{ items: [], repeat: [] }];
}

interface Quote { ref: string; who: string; text: string }
interface Group { q: (typeof ENTOURAGE)[number]; qi: number; quotes: Quote[] }

export function groupsOf(proches: Proche[]): Group[] {
  return ENTOURAGE.map((q, qi) => ({
    q, qi,
    quotes: proches.map((p) => ({ ref: p.ref, who: p.from.trim() || 'Une personne proche', text: (p.answers[q.id] ?? '').trim().replace(/\s+/g, ' ') })).filter((x) => x.text),
  })).filter((g) => g.quotes.length);
}
export const flatItems = (groups: Group[]) => groups.flatMap((g, gi) => [{ kind: 'head' as const, g: gi, qi: -1 }, ...g.quotes.map((_, qi) => ({ kind: 'quote' as const, g: gi, qi }))]);

const groupStyle = (g: Group) => ({ ['--q' as string]: `var(--ik-${QUOTE_COLORS[g.qi % 4]})`, ['--qT' as string]: `var(--ik-${QUOTE_COLORS[g.qi % 4]}T)` });

/** Pages « Ce que disent mes proches » : toutes les réponses, en entier, réparties sur autant de pages que nécessaire. */
function ProchesPages({ state, proches, date, onPages }: { state: IkigaiState; proches: Proche[]; date?: Date; onPages?: (n: number) => void }) {
  const name = fullName(state);
  const groups = useMemo(() => groupsOf(proches), [proches]);
  const flat = useMemo(() => flatItems(groups), [groups]);
  const sig = JSON.stringify(groups.map((g) => g.quotes.map((x) => [x.ref, x.text.length, x.who])));
  const [pages, setPages] = useState<QPage[] | null>(null);
  const measure = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = measure.current;
    if (!root) return;
    const box = root.querySelector<HTMLElement>('.sheet__quotes')!;
    const els = Array.from(root.querySelectorAll<HTMLElement>('[data-mi]'));
    const mb = (el: HTMLElement) => parseFloat(getComputedStyle(el).marginBottom) || 0;
    const items: QItem[] = els.map((el, i) => {
      const f = flat[i];
      let h = el.offsetHeight + mb(el);
      const last = f.kind === 'quote' && (flat[i + 1]?.kind !== 'quote');
      if (last) h += mb(el.parentElement!);
      return { kind: f.kind, g: f.g, h: Math.ceil(h) };
    });
    setPages(paginateQuotes(items, box.clientHeight - 4));
  }, [sig, flat]);
  const total = 1 + (pages?.length ?? 1);
  useLayoutEffect(() => { onPages?.(total); }, [total, onPages]);
  const people = proches.length;
  const head = (i: number, extra?: string) => (
    <>
      <header className="sheet__head">
        <span className="label">Mon ikigai{name ? ` · ${name}` : ''}</span>
        <span className="sheet__date">{frDate(date)}</span>
      </header>
      <h2 className="sheet__title">Ce que disent mes proches{i > 0 ? ' (suite)' : ''}</h2>
      <p className="sheet__intro">{extra ?? `${people} personne${people > 1 ? 's' : ''} ${people > 1 ? 'ont' : 'a'} répondu à mon invitation.`}</p>
      <hr className="sheet__rule" />
    </>
  );
  const renderChunk = (idx: number[], repeat: number[]) => {
    // Regroupe les éléments consécutifs d'un même groupe dans une section.
    const secs: { g: number; heads: boolean; quotes: number[] }[] = [];
    for (const g of repeat) secs.push({ g, heads: true, quotes: [] });
    for (const i of idx) {
      const f = flat[i];
      let cur = secs[secs.length - 1];
      if (!cur || cur.g !== f.g) { cur = { g: f.g, heads: false, quotes: [] }; secs.push(cur); }
      if (f.kind === 'head') cur.heads = true; else cur.quotes.push(f.qi);
    }
    return secs.map((sec, k) => {
      const g = groups[sec.g];
      return (
        <section key={`${sec.g}-${k}`} className="sheet__qgroup" style={groupStyle(g)}>
          {sec.heads && <h3 className="label sheet__q">{g.q.text}{repeat.includes(sec.g) ? ' (suite)' : ''}</h3>}
          {sec.quotes.map((qi) => { const x = g.quotes[qi]; return (
            <blockquote key={x.ref} className="sheet__quote"><p>« {x.text} »</p><footer>— {x.who}</footer></blockquote>
          ); })}
        </section>
      );
    });
  };
  return (
    <>
      {/* Mesure hors écran (non exportée : hors du conteneur .sheets > .sheet). */}
      <div className="sheet-measure" aria-hidden="true" ref={measure} key={sig}>
        <div className="sheet sheet--proches">
          {head(0)}
          <div className="sheet__quotes sheet__quotes--measure">
            {groups.map((g, gi) => (
              <section key={g.q.id} className="sheet__qgroup" style={groupStyle(g)}>
                <h3 className="label sheet__q" data-mi={`h${gi}`}>{g.q.text}</h3>
                {g.quotes.map((x) => <blockquote key={x.ref} className="sheet__quote" data-mi="q"><p>« {x.text} »</p><footer>— {x.who}</footer></blockquote>)}
              </section>
            ))}
          </div>
        </div>
      </div>
      {(pages ?? [{ items: flat.map((_, i) => i), repeat: [] }]).map((pg, i) => (
        <div key={i} className="sheet sheet--proches" data-proches-page={i + 1}>
          {head(i, i > 0 ? `Suite des réponses de mes proches.` : undefined)}
          <div className="sheet__quotes sheet__quotes--paged">{renderChunk(pg.items, pg.repeat)}</div>
          <footer className="sheet__foot">
            <span className="sheet__logo">ikigai</span>
            <span>{i + 2} / {total}</span>
          </footer>
        </div>
      ))}
    </>
  );
}
