import { existsSync, globSync, readFileSync } from 'node:fs'

const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const branch = process.env.GITHUB_REF_NAME
const pre = existsSync('.changeset/pre.json') ? json('.changeset/pre.json') : undefined
const publishing = process.argv.includes('--publish')

if (branch === 'next') {
  if (pre?.mode !== 'pre' || !['beta', 'rc'].includes(pre.tag)) {
    throw new Error('next requires active Changesets beta or rc mode. Check .changeset/pre.json.')
  }
} else if (branch !== 'main' || (pre !== undefined && (publishing || pre.mode !== 'exit'))) {
  // Promotion may carry exit intent into versioning, but never into publishing.
  throw new Error('Stable releases require main with prerelease mode cleared before publishing.')
}

if (publishing) {
  for (const path of globSync('packages/*/package.json')) {
    const { name, version, private: isPrivate } = json(path)
    if (isPrivate) continue
    const response = await fetch(`https://registry.npmjs.org/${encodeURIComponent(name)}`)
    if (!response.ok) throw new Error(`Cannot verify published versions for ${name}: HTTP ${response.status}`)
    const { versions } = await response.json()
    if (Object.hasOwn(versions, version)) continue // Changesets skips this version too.

    const stable = /^\d+\.\d+\.\d+$/
    const channel = /^\d+\.\d+\.\d+-(beta|rc)\.\d+$/.exec(version)?.[1]
    if (branch === 'main' ? !stable.test(version) : channel !== pre.tag) {
      throw new Error(`Refusing to publish ${name}@${version} from ${branch}; expected ${pre?.tag ?? 'stable'}.`)
    }
    // Changesets v2 can select latest for packages with only prerelease history.
    if (branch === 'next' && !Object.keys(versions).some((v) => stable.test(v))) {
      throw new Error(`Refusing to prerelease ${name} before its first stable release.`)
    }
  }
}
