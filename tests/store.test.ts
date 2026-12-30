import { beforeEach, describe, expect, it } from 'vitest';
import { STORAGE_KEY, clearState, emptyState, formulaSentence, hasProgress, loadState, placeKeys, sanitize, saveState, splitItems, candidatesFor } from '../src/lib/store';
import { CIRCLE_LABELS } from '../src/lib/content';

beforeEach(() => localStorage.clear());

describe('stockage local', () => {
  it('sauvegarde puis recharge l’état', () => {
    const s = emptyState();
    s.answers['love-1'] = 'la musique';
    s.identity.prenom = 'Awa';
    expect(saveState(s)).toBe(true);
    const back = loadState();
    expect(back.answers['love-1']).toBe('la musique');
    expect(back.identity.prenom).toBe('Awa');
    expect(back.updatedAt).toBeTypeOf('string');
  });
  it('ignore un contenu corrompu', () => {
    localStorage.setItem(STORAGE_KEY, '{pas du json');
    expect(loadState()).toEqual(emptyState());
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, answers: { a: 3, b: 'ok' }, keys: { love: 'x' }, checklist: { energie: 'oui' } }));
    const s = loadState();
    expect(s.answers).toEqual({ b: 'ok' });
    expect(s.keys.love).toEqual([]);
    expect(s.checklist.energie).toBe(false);
  });
  it('rejette une version inconnue', () => {
    expect(sanitize({ v: 2, answers: { a: 'b' } })).toEqual(emptyState());
  });
  it('efface toutes les clés de l’application, et seulement elles', () => {
    saveState(emptyState());
    localStorage.setItem('ikigai.autre', '1');
    localStorage.setItem('autre-site', '1');
    clearState();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem('ikigai.autre')).toBeNull();
    expect(localStorage.getItem('autre-site')).toBe('1');
  });
  it('détecte une progression', () => {
    const s = emptyState();
    expect(hasProgress(s)).toBe(false);
    s.tags.passions = ['vidéo'];
    expect(hasProgress(s)).toBe(true);
  });
});

describe('synthèse', () => {
  it('découpe les réponses en éléments', () => {
    expect(splitItems('Dessiner, monter des vidéos; écouter\nla photo')).toEqual(['Dessiner', 'monter des vidéos', 'écouter', 'la photo']);
  });
  it('propose les étiquettes puis les réponses, sans doublon', () => {
    const s = emptyState();
    s.tags.passions = ['Vidéo'];
    s.answers['love-1'] = 'vidéo, dessin';
    expect(candidatesFor(s, 'love')).toEqual(['Vidéo', 'dessin']);
  });
  it('place les éléments dans les bonnes intersections', () => {
    const p = placeKeys({ love: ['vidéo', 'dessin', 'x'], good: ['Vidéo', 'x'], need: ['santé', 'x'], paid: ['santé', 'x'] });
    expect(p.passion).toEqual(['vidéo']);
    expect(p.vocation).toEqual(['santé']);
    expect(p.love).toEqual(['dessin']);
    expect(p.ikigai).toEqual(['x']);
  });
  it('compose la phrase guidée avec des repères', () => {
    const f = { cible: 'les lycéens', probleme: '', competences: 'la vidéo', impact: '' };
    expect(formulaSentence(f)).toBe('J’aide les lycéens à résoudre [problème] grâce à la vidéo afin de créer [impact].');
  });
  it('isole les libellés courts des cercles', () => {
    expect(Object.keys(CIRCLE_LABELS)).toEqual(['love', 'good', 'need', 'paid']);
  });
});
