import React from 'react';
import { render, screen } from '@testing-library/react-native';
import Markdown from 'react-native-markdown-display';

// Le chat IA affiche les réponses avec react-native-markdown-display. Ce test
// vérifie que le rendu reste correct avec les versions de markdown-it et
// linkify-it imposées par "overrides" (correctifs de sécurité).
const SAMPLE = [
  '# Diabète',
  'Le **diabète de type 2** est une maladie _chronique_.',
  '',
  '- Soif intense',
  '- Urines fréquentes',
  '',
  '1. Mesurer la glycémie',
  '2. Consulter',
  '',
  '| Type | Cause |',
  '| --- | --- |',
  '| 1 | Auto-immune |',
  '| 2 | Insulinorésistance |',
  '',
  '---',
  'Valeur `HbA1c` et lien https://example.org/info pour en savoir plus.',
].join('\n');

describe('Rendu Markdown du chat', () => {
  it('rend titres, gras, listes, tableau, code et lien', () => {
    render(<Markdown>{SAMPLE}</Markdown>);
    for (const text of [
      'Diabète',
      'diabète de type 2',
      'chronique',
      'Soif intense',
      'Urines fréquentes',
      'Mesurer la glycémie',
      'Consulter',
      'Type',
      'Cause',
      'Auto-immune',
      'Insulinorésistance',
      'HbA1c',
      'https://example.org/info',
    ]) {
      expect(screen.getAllByText(text, { exact: false }).length).toBeGreaterThan(0);
    }
  });

  it("n'exécute ni ne rend de HTML brut", () => {
    render(<Markdown>{'Texte <script>alert(1)</script> <img src="x" onerror="alert(1)"> fin'}</Markdown>);
    expect(screen.getByText('Texte', { exact: false })).toBeTruthy();
    expect(screen.queryByText('alert(1)')).toBeNull();
  });
});
