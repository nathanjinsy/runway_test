// Runs the tests. Windows can hand over this folder as c:\ or C:\, and the test runner treats the two as different
// places and then finds no tests, so it is started from the folder's real name.
// node scripts/test.mjs [file ...]
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import os from 'node:os';

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); // whoever watches the airport meanwhile goes first
const root = realpathSync.native(path.resolve(import.meta.dirname, '..'));
const cli = path.join(root, 'node_modules', 'vitest', 'vitest.mjs');
process.exit(spawnSync(process.execPath, [cli, 'run', '--testTimeout=120000', ...process.argv.slice(2)], { cwd: root, stdio: 'inherit' }).status ?? 1);
