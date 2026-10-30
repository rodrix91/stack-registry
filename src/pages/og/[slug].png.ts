import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import fs from 'node:fs';
import { listings } from '../../lib';
import { SITE } from '../../config';
const bold = fs.readFileSync('src/assets/fonts/Inter-700.ttf'); const reg = fs.readFileSync('src/assets/fonts/Inter-400.ttf');
export async function getStaticPaths() { const l = await listings(); return [{ params: { slug: 'default' }, props: { title: 'The tools your AI agent actually needs.', sub: SITE.tagline } }, ...l.map(x => ({ params: { slug: x.slug }, props: { title: x.name, sub: x.description.slice(0, 140) } }))]; }
const h = (type: string, style: object, children?: unknown) => ({ type, props: { style, children } });
export async function GET({ props }: { props: { title: string; sub: string } }) {
  const svg = await satori(h('div', { width: 1200, height: 630, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 72, background: '#0a0b0a', color: '#eef1ec', fontFamily: 'Inter' }, [
    h('div', { display: 'flex', alignItems: 'center', gap: 16, fontSize: 30, fontWeight: 700 }, [h('div', { width: 40, height: 40, borderRadius: 10, background: '#c8f542' }), SITE.name]),
    h('div', { display: 'flex', flexDirection: 'column', gap: 20 }, [h('div', { fontSize: 76, fontWeight: 700, letterSpacing: -3, lineHeight: 1.05 }, props.title), h('div', { fontSize: 32, color: '#a3aba5', lineHeight: 1.3 }, props.sub)]),
    h('div', { display: 'flex', fontSize: 24, color: '#c8f542' }, 'stackregistry · verified configs for AI agents'),
  ]) as any, { width: 1200, height: 630, fonts: [{ name: 'Inter', data: bold, weight: 700 }, { name: 'Inter', data: reg, weight: 400 }] });
  return new Response(new Resvg(svg).render().asPng(), { headers: { 'Content-Type': 'image/png' } });
}
