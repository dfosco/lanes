// Run from the maintained checkout: node scripts/install-live-skills.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIVE_SKILL_NAMES } from '../src/lib/lane-manager-install.js';
import { installLiveSkill } from './install-lane-manager.js';

export function installLanesSkills({
  sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.agents/skills'),
  ...options
} = {}) {
  // Validate every source before replacing any existing installation.
  const sources = LIVE_SKILL_NAMES.map(name => {
    const source = fs.realpathSync(path.join(sourceRoot, name));
    if (!fs.statSync(path.join(source, 'SKILL.md')).isFile()) throw new Error(`${name} source is missing SKILL.md`);
    return { name, source };
  });
  const results = sources.flatMap(({ name, source }) => installLiveSkill({ ...options, name, source }));
  const canonicalRoot = fs.realpathSync(sourceRoot);
  for (const { target } of results.filter(({ target }) => path.basename(target) === 'lane-worker')) {
    const retired = path.join(path.dirname(target), 'lane-dev');
    let stat;
    try { stat = fs.lstatSync(retired); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (!stat?.isSymbolicLink()) continue;
    const source = path.resolve(path.dirname(retired), fs.readlinkSync(retired));
    if (path.basename(source) !== 'lane-dev') continue;
    let parent;
    try { parent = fs.realpathSync(path.dirname(source)); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (parent === canonicalRoot) fs.unlinkSync(retired);
  }
  return results;
}

export const installClipsSkills = installLanesSkills;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(installLanesSkills(), null, 2));
}
