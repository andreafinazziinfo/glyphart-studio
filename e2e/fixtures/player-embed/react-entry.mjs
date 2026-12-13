// Browser entry for the E2E page: React + the BUILT wrapper (packages/player/dist/react.mjs) and its built core.
import { createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { GlyphPlayer } from '../../../packages/player/dist/react.mjs';

const preset = btoa(JSON.stringify({ scene: 'topo_waves', renderStyle: 'halftone', cellSize: 10 }));

function App() {
  const [scene, setScene] = useState('ribbons');
  return h(
    'main',
    null,
    h('h1', null, 'GlyphPlayer React embed'),
    h('button', { id: 'toggle', onClick: () => setScene('sdf_torus') }, 'Change scene'),
    h(GlyphPlayer, { id: 'a', scene, label: 'Ribbons artwork', style: { width: 480, height: 270 }, ref: (el) => (window.__playerEl = el) }),
    h(GlyphPlayer, { id: 'b', preset, label: 'Preset artwork', style: { width: 480, height: 270 } })
  );
}

createRoot(document.getElementById('root')).render(h(App));
