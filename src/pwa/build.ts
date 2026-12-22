import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

/** Adds sw.js to the build, with the list of files to save. The version changes when any of those files changes. */
export function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const source = readFileSync(new URL('./sw.js', import.meta.url), 'utf8');
        const built = Object.keys(bundle).sort();
        // Negative 01 opens with every photo, so it is part of the core.
        const isLook = (file: string) => /\.(cube|bin)$/.test(file) && !/negative-01/.test(file);
        // The other alphabets of the font load only when a file name needs them.
        const isExtra = (file: string) => /geist-(?!latin-wght)/.test(file) || file === 'index.html';
        const looks = built.filter(isLook);
        const core = built.filter((file) => !isLook(file) && !isExtra(file));
        const folder = new URL('../../public/', import.meta.url);
        const page = bundle['index.html'];
        if (page?.type !== 'asset') throw new Error('The build has no index.html');
        const hash = createHash('sha256').update(source).update(page.source).update(JSON.stringify([core, looks]));
        const shared = readdirSync(folder).filter((file) => !file.startsWith('.')).sort();
        for (const file of shared) hash.update(readFileSync(new URL(file, folder)));
        const values = { VERSION: hash.digest('hex').slice(0, 12), CORE: ['./', ...core, ...shared], LOOKS: looks };
        const code = Object.entries(values).reduce((text, [name, value]) => text.replace(`'__${name}__'`, () => JSON.stringify(value)), source);
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: code });
      },
    },
  };
}
