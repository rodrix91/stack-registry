import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import fs from 'node:fs';
import { listings } from '../../lib';
import { SITE } from '../../config';
const brico = fs.readFileSync('src/assets/fonts/Brico-700.ttf'); const plex = fs.readFileSync('src/assets/fonts/Plex-500.ttf');
export async function getStaticPaths() { const l = await listings(); return [{ params: { slug: 'default' }, props: { id: 'INDEX', title: 'Every tool your agent can plug into, on file.', sub: SITE.tagline } }, ...l.map(x => ({ params: { slug: x.slug }, props: { id: x.rid, title: x.name, sub: x.description.slice(0, 120) } }))]; }
const h = (type: string, style: object, children?: unknown) => ({ type, props: { style, children } });
export async function GET({ props }: { props: { id: string; title: string; sub: string } }) {
  const svg = await satori(h('div', { width: 1200, height: 630, display: 'flex', background: '#eef0f6', padding: 48, fontFamily: 'Brico' }, [
    h('div', { display: 'flex', flexDirection: 'column', width: '100%', background: '#fbfbfd', border: '3px solid #0d1238', borderRadius: 8, boxShadow: '16px 16px 0 #2b2bd9', padding: 56, justifyContent: 'space-between' }, [
      h('div', { display: 'flex', justifyContent: 'space-between', fontFamily: 'Plex', fontSize: 26, color: '#2b2bd9' }, [h('div', {}, props.id), h('div', { border: '3px solid #2b2bd9', padding: '6px 14px', borderRadius: 6 }, 'ON FILE')]),
      h('div', { display: 'flex', flexDirection: 'column', gap: 18 }, [h('div', { fontSize: 78, color: '#0d1238', letterSpacing: -2, lineHeight: 1 }, props.title), h('div', { fontFamily: 'Plex', fontSize: 26, color: '#3d4470', lineHeight: 1.35 }, props.sub)]),
      h('div', { display: 'flex', fontSize: 34, color: '#0d1238', borderTop: '3px solid #0d1238', paddingTop: 18 }, 'Stack Registry — index of agent tools'),
    ])]) as any, { width: 1200, height: 630, fonts: [{ name: 'Brico', data: brico, weight: 700 }, { name: 'Plex', data: plex, weight: 500 }] });
  return new Response(new Resvg(svg).render().asPng(), { headers: { 'Content-Type': 'image/png' } });
}
