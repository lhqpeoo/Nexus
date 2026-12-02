import { describe, expect, it } from 'vitest';
import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { animateStatContent } from '../src/components/shared/AdminAnimatedStat';

const render = (value: Parameters<typeof animateStatContent>[0], progress: number) => renderToStaticMarkup(createElement('span', null, animateStatContent(value, progress)));
describe('Admin summary count formatting', () => {
  it('counts Vietnamese currency and grouped numbers while preserving final values exactly', () => {
    expect(render('536.180.000 ₫', 0)).toContain('0 ₫');
    expect(render('536.180.000 ₫', 0.5)).toContain('268.090.000 ₫');
    expect(render('536.180.000 ₫', 1)).toContain('536.180.000 ₫');
    expect(render('1.245', 0.5)).toContain('623');
  });
  it('supports fragments and percentages without changing descriptive text', () => {
    expect(render(createElement(Fragment, null, '99.2%'), 0.5)).toContain('49.6%');
    expect(render(createElement('strong', null, 60), 0.5)).toContain('<strong>30</strong>');
    expect(render('Vừa xong', 0)).toContain('Vừa xong');
  });
});
