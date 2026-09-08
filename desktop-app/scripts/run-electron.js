const path = require('node:path');
const { spawnSync } = require('node:child_process');

const electronPath = path.join(__dirname, '..', 'node_modules', 'electron', 'dist', 'electron.exe');
const result = spawnSync(electronPath, ['.'], { stdio: 'inherit', windowsHide: false });

if (result.error) throw result.error;
process.exit(result.status ?? 1);
