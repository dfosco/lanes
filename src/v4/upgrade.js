import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const upgradeHelp = 'lanes upgrade  Upgrade the active global CLI to the stable npm release and refresh bundled skills'

function run(command, args, options, action) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options })
  if (result.error) throw Error(`${action}: ${result.error.message}`)
  if (result.status !== 0) throw Error(`${action}: ${result.signal ?? `exit ${result.status}`}`)
}

export function upgradeCommand(args) {
  if (args.length) throw Error(upgradeHelp)

  const windows = process.platform === 'win32'
  const packageRoot = dirname(fileURLToPath(new URL('../../package.json', import.meta.url)))
  const scope = dirname(packageRoot)
  const modules = dirname(scope)
  const modulesParent = dirname(modules)
  const prefix = windows ? modulesParent : dirname(modulesParent)
  const shim = windows ? join(prefix, 'lanes.cmd') : join(prefix, 'bin', 'lanes')
  if (basename(packageRoot) !== 'lanes' || basename(scope) !== '@dfosco' ||
      basename(modules) !== 'node_modules' || (!windows && basename(modulesParent) !== 'lib') ||
      !existsSync(shim)) {
    throw Error('Run lanes upgrade from an npm global installation of @dfosco/lanes.')
  }

  // Pass the prefix through npm config so Windows shell parsing cannot alter it.
  const env = Object.fromEntries(Object.entries(process.env)
    .filter(([name]) => name.toLowerCase() !== 'npm_config_prefix'))
  env.npm_config_prefix = prefix
  run(windows ? 'npm.cmd' : 'npm', ['install', '--global', '@dfosco/lanes@latest'],
    { env, shell: windows }, 'Lanes package upgrade failed')

  // Use the replacement package even if npm lifecycle scripts were disabled.
  run(process.execPath, [join(packageRoot, 'src', 'cli.js'), 'skills', 'install'],
    { stdio: ['ignore', 'inherit', 'inherit'] }, 'Lanes package installed, but skill refresh failed')
}
