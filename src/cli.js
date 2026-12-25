#!/usr/bin/env node
import {run} from './v4/cli.js'
import {version} from './version.js'

const args = process.argv.slice(2)
try {
  if (['--version','-v','version'].includes(args[0])) console.log(version)
  else await run(args[0]==='v4'?args.slice(1):args)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
