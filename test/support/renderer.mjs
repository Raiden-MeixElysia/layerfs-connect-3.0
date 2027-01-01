// Loads the renderer's own modules into a Node test, by the names the app imports them by
// (`@/data/strata`). Words come back in English with their {values} filled in.
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const ROOTS = { '@/': 'src/renderer/src/', '@shared/': 'src/shared/' }
const WORDS = `data:text/javascript,${encodeURIComponent(`
  export const t = (text, values = {}) => text.replace(/\\{(\\w+)\\}/g, (_, key) => String(values[key] ?? '{' + key + '}'))
  export const getLocale = () => 'en'
  export const localeTag = () => 'en-US'
  export const useI18n = () => ({ t, locale: 'en' })
`)}`

registerHooks({
  resolve(name, context, next) {
    if (name === '@/i18n') return { url: WORDS, format: 'module', shortCircuit: true }
    const alias = Object.keys(ROOTS).find((start) => name.startsWith(start))
    return alias ? { url: pathToFileURL(resolve(root, ROOTS[alias], `${name.slice(alias.length)}.ts`)).href, format: 'module', shortCircuit: true } : next(name, context)
  },
  load(url, context, next) {
    if (!url.startsWith('file:') || !url.endsWith('.ts')) return next(url, context)
    const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023, verbatimModuleSyntax: true } })
    return { format: 'module', source: outputText, shortCircuit: true }
  },
})

export const load = (name) => import(name)
