import { useEffect, useRef } from 'react';
import { DRAW_MAKER_CSS, DRAW_MAKER_HTML, mountDrawMaker } from './drawMaker.mjs';

export default function OrganiserTab() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const root = el.shadowRoot ?? el.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${DRAW_MAKER_CSS}</style>${DRAW_MAKER_HTML}`;
    mountDrawMaker(root);
  }, []);
  return <div ref={host} className="organiser-host" />;
}
