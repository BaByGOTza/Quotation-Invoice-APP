const path = require('node:path');
const { spawnSync } = require('node:child_process');

const workspaceRoot = path.join(__dirname, '..');
let workingDirectory = path.join(workspaceRoot, 'desktop-app');

if (process.platform === 'win32') {
  spawnSync('subst.exe', ['Q:', '/D'], { stdio: 'ignore' });
  const mapping = spawnSync('subst.exe', ['Q:', workspaceRoot], { stdio: 'inherit' });
  if (mapping.status !== 0) {
    process.exit(mapping.status ?? 1);
  }
  workingDirectory = 'Q:\\desktop-app';
}

const npmExecutable = process.env.npm_execpath;
const command = npmExecutable ? process.execPath : (process.platform === 'win32' ? 'npm.cmd' : 'npm');
const args = npmExecutable ? [npmExecutable, 'run', 'build'] : ['run', 'build'];
const result = spawnSync(command, args, {
  cwd: workingDirectory,
  stdio: 'inherit',
  shell: !npmExecutable && process.platform === 'win32',
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);