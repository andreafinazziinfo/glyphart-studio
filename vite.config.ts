import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { dracoSingleDecoderPlugin } from './build/dracoSingleDecoderPlugin.ts';
import { UI_LOCALE } from './src/i18n/locale.ts';

const CSP_META = /<meta http-equiv="Content-Security-Policy"[^>]*>\s*/i;

/**
 * index.html carries a strict CSP <meta>. The dev server needs inline scripts (React refresh
 * preamble), so the meta is removed there; in the single-file build the inlined bundle is allowed
 * by adding its sha256 hash to script-src (no 'unsafe-inline' for scripts).
 */
function cspPlugin(isSingleFile: boolean): Plugin[] {
  let outDir = 'dist';
  return [
    {
      name: 'glyphart-csp-dev',
      apply: 'serve',
      transformIndexHtml: (html) => html.replace(CSP_META, ''),
    },
    {
      // file:// cannot fetch a manifest and the single file never registers a service worker
      name: 'glyphart-singlefile-no-manifest',
      apply: 'build',
      transformIndexHtml: (html) =>
        isSingleFile ? html.replace(/<link rel="manifest"[^>]*>\s*/i, '') : html,
    },
    {
      name: 'glyphart-csp-singlefile',
      apply: 'build',
      enforce: 'post',
      configResolved(config) {
        outDir = path.resolve(config.root, config.build.outDir);
      },
      closeBundle() {
        if (!isSingleFile) return;
        const file = path.join(outDir, 'index.html');
        if (!existsSync(file)) return;
        let html = readFileSync(file, 'utf8');
        const hashes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map(
          (m) => `'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`
        );
        if (hashes.length > 0) {
          html = html.replace(/(script-src[^;"]*)/, `$1 ${hashes.join(' ')}`);
          writeFileSync(file, html);
        }
      },
    },
  ];
}

/** Fills the `<html lang>` placeholder of index.html from `src/i18n/locale.ts` (single source of the UI language). */
function uiLocalePlugin(): Plugin {
  return {
    name: 'glyphart-ui-locale',
    transformIndexHtml: (html) => html.replaceAll('%UI_LOCALE%', UI_LOCALE),
  };
}

/** Emits dist/sw.js from src/pwa/sw.template.js with the precache list of the built bundle. */
function swPlugin(): Plugin {
  let outDir = 'dist';
  let root = process.cwd();
  return {
    name: 'glyphart-sw',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      root = config.root;
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const walk = (dir: string): string[] =>
        readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
          e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]
        );
      const skip = /(^|\/)(sw\.js|llms\.txt|precache-manifest\.json)$|\.map$/;
      const urls = walk(outDir)
        .map((f) => path.relative(outDir, f).split(path.sep).join('/'))
        .filter((f) => !skip.test(f))
        .sort();
      const hash = createHash('sha256');
      for (const u of urls) hash.update(u).update(readFileSync(path.join(outDir, u)));
      const version = hash.digest('hex').slice(0, 12);
      const tpl = readFileSync(path.resolve(root, 'src/pwa/sw.template.js'), 'utf8')
        .replace('__GLYPHART_SW_VERSION__', version)
        .replace('__GLYPHART_PRECACHE__', JSON.stringify(urls));
      writeFileSync(path.join(outDir, 'sw.js'), tpl);
      writeFileSync(
        path.join(outDir, 'precache-manifest.json'),
        JSON.stringify({ version, urls }, null, 2)
      );
    },
  };
}

export default defineConfig(({ mode }) => {
  const isSingleFile = mode === 'singlefile';

  return {
    define: { __GLYPHART_PWA__: JSON.stringify(!isSingleFile) },
    plugins: [
      react(),
      tailwindcss(),
      uiLocalePlugin(),
      dracoSingleDecoderPlugin(),
      ...cspPlugin(isSingleFile),
      ...(isSingleFile ? [] : [swPlugin()]),
      ...(isSingleFile ? [viteSingleFile()] : []),
    ],
    build: {
      target: 'es2020',
      cssTarget: ['chrome111', 'safari16.4', 'firefox128'],
      cssCodeSplit: !isSingleFile,
      ...(isSingleFile
        ? { assetsInlineLimit: 100000000 }
        : {
            rolldownOptions: {
              output: {
                codeSplitting: {
                  groups: [
                    {
                      name: 'vendor-react',
                      test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                      priority: 50,
                    },
                    {
                      name: 'vendor-3d',
                      test: /[\\/]node_modules[\\/](three|@pixiv[\\/]three-vrm)[\\/]/,
                      priority: 40,
                    },
                    {
                      name: 'vendor-icons',
                      test: /[\\/]node_modules[\\/]lucide-react[\\/]/,
                      priority: 35,
                    },
                    {
                      name: 'vendor-flow',
                      test: /[\\/]node_modules[\\/](@xyflow[\\/]react|@xyflow[\\/]system)[\\/]/,
                      priority: 30,
                    },
                    {
                      name: 'vendor-media',
                      test: /[\\/]node_modules[\\/]mediabunny[\\/]/,
                      priority: 25,
                    },
                    {
                      name: 'vendor-gif',
                      test: /[\\/]node_modules[\\/]gifenc[\\/]/,
                      priority: 24,
                    },
                  ],
                },
              },
            },
          }),
    },
  };
});
