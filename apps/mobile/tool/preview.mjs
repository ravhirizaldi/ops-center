import { spawn, execFileSync } from 'node:child_process'
import { cpSync, existsSync, readFileSync, rmSync, watch, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const mobile = resolve(import.meta.dirname, '..')
const host = resolve(mobile, 'build/orbitail_preview')
const device = process.argv[2]
if (!device) throw new Error('Usage: node tool/preview.mjs DEVICE')

// Keep the generated Android host independent of production signing, Firebase and services.
if (!existsSync(`${host}/android/app/build.gradle.kts`)) {
  execFileSync(
    'flutter',
    ['create', '--no-pub', '--empty', '--platforms=android', '--org=id.codifiedtech', host],
    { cwd: mobile, stdio: 'inherit' },
  )
}
process.chdir(host)
const gradle = 'android/app/build.gradle.kts'
const config = readFileSync(gradle, 'utf8')
if (!config.includes('applicationId = "id.codifiedtech.orbitail_preview"')) {
  throw new Error('Unexpected preview application ID')
}
writeFileSync(
  gradle,
  config.replace('flutter.ndkVersion', '"28.2.13676358"').replace('flutter.minSdkVersion', '33'),
)
const manifest = 'android/app/src/main/AndroidManifest.xml'
writeFileSync(
  manifest,
  readFileSync(manifest, 'utf8').replace(
    'android:label="orbitail_preview"',
    'android:label="Orbitail Preview"',
  ),
)
for (const path of ['android/gradle.properties', 'lib', 'assets', 'pubspec.yaml', 'pubspec.lock']) {
  cpSync(`${mobile}/${path}`, path, { recursive: true })
}
cpSync(`${mobile}/tool/preview.dart`, 'preview.dart')
cpSync(`${mobile}/tool/avatars`, 'assets', { recursive: true })
rmSync('flutter.pid', { force: true })

// Avoid running Gradle and the hot-reload compiler concurrently under the memory cap.
const runner = spawn(
  'bash',
  [
    `${mobile}/limited.sh`,
    'bash',
    '-ec',
    `flutter pub get --offline
   flutter build apk --debug --no-pub --target-platform android-arm64 -t preview.dart
   exec flutter run --debug --no-pub --use-application-binary=build/app/outputs/flutter-apk/app-debug.apk --pid-file=flutter.pid -t preview.dart -d "$1"`,
    'preview',
    device,
  ],
  { stdio: ['pipe', 'inherit', 'inherit'] },
)
const ready = watch('.', (_, file) => {
  if (file !== 'flutter.pid' || !existsSync(file)) return
  const pid = Number(readFileSync(file, 'utf8'))
  if (!Number.isSafeInteger(pid) || pid < 2) return
  ready.close()
  if (process.env.NOTIFY_SOCKET) execFileSync('systemd-notify', ['--ready'])
  console.log('Orbitail Preview ready. Save lib/*.dart to reload.')
})
let timer
watch(`${mobile}/lib`, (_, file) => {
  if (!file?.endsWith('.dart') || !existsSync(`${mobile}/lib/${file}`)) return
  cpSync(`${mobile}/lib/${file}`, `lib/${file}`)
  clearTimeout(timer)
  timer = setTimeout(() => {
    if (existsSync('flutter.pid')) {
      const pid = Number(readFileSync('flutter.pid', 'utf8'))
      if (Number.isSafeInteger(pid) && pid > 1) process.kill(pid, 'SIGUSR1')
    }
  }, 350)
})
runner.on('exit', (code) => process.exit(code ?? 1))
process.on('SIGTERM', () => runner.stdin.end('q'))
process.on('SIGINT', () => runner.stdin.end('q'))
