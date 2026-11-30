/**
 * LDNlay Clean Production Web Bundler (build-web.js)
 * Zero-dependency Node script that copies only production web assets into dist-web/.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT_DIR = __dirname;
const DIST_DIR = path.join(ROOT_DIR, 'dist-web');

const WEB_FILES = [
  'index.html',
  'style.css',
  'app.js',
  'audio-engine.js',
  'storage.js',
  'manifest.json',
  'sw.js'
];

const WEB_DIRS = ['icons'];

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.copyFileSync(src, dest);
  }
}

function buildWeb() {
  if (fs.existsSync(DIST_DIR)) {
    fs.rmSync(DIST_DIR, { recursive: true, force: true });
  }
  fs.mkdirSync(DIST_DIR, { recursive: true });

  for (const file of WEB_FILES) {
    const src = path.join(ROOT_DIR, file);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing required web asset: ${file}`);
    }
    fs.copyFileSync(src, path.join(DIST_DIR, file));
  }

  for (const dir of WEB_DIRS) {
    const src = path.join(ROOT_DIR, dir);
    if (fs.existsSync(src)) {
      copyRecursive(src, path.join(DIST_DIR, dir));
    }
  }

  console.log(`Built clean production web bundle at ${DIST_DIR}`);
}

buildWeb();

