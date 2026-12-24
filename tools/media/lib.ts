import { spawn } from 'node:child_process'

/** Runs a program without a shell, so file names are never read as commands. */
export function run(
  command: string,
  args: string[],
  wanted: 'out' | 'err' = 'out',
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    let err = ''
    child.stdout.on('data', (chunk) => {
      out += chunk
    })
    child.stderr.on('data', (chunk) => {
      // ffmpeg can be very chatty; only the end says what went wrong.
      err = (err + chunk).slice(-4000)
    })
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) resolve(wanted === 'out' ? out : err)
      else reject(new Error(`${command} failed (${code}):\n${err}`))
    })
  })
}

export const ffmpeg = (args: string[]) =>
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args])
