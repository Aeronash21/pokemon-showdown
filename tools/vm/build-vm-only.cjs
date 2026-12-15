/**
 * After an update with GitHub's build of the game server (tools/vm/update.sh),
 * builds the TypeScript files only this VM has (ones git doesn't track, such as
 * private chat plugins), which GitHub's build can't include. The rest of the
 * build is GitHub's.
 *
 * Usage, in the game server's folder: node tools/vm/build-vm-only.cjs
 */
'use strict';

const fs = require('fs');
const { execFileSync } = require('child_process');

const tracked = new Set(execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0'));

// (the same files tools/build-utils.js builds)
const isBuilt = file => (file.endsWith('.tsx') ||
	(file.endsWith('.ts') && !file.endsWith('.d.ts') && !file.includes('global')));
const skipped = new Set(['node_modules', 'logs', 'databases', 'dist', '.git']);

const files = [];
function find(dir) {
	for (const entry of fs.readdirSync(dir || '.', { withFileTypes: true })) {
		const file = dir ? `${dir}/${entry.name}` : entry.name;
		if (entry.isDirectory()) {
			if (!skipped.has(entry.name)) find(file);
		} else if (entry.isFile() && isBuilt(file) && !tracked.has(file)) {
			files.push(file);
		}
	}
}
find('');

if (files.length) {
	console.log(`Building this VM's own files: ${files.join(', ')}`);
	require('esbuild').buildSync({
		entryPoints: files.map(file => `./${file}`),
		outdir: './dist',
		outbase: '.',
		format: 'cjs',
		tsconfig: './tsconfig.json',
		sourcemap: false,
	});
}
