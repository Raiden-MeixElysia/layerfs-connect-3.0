import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const i18nDir = join(root, 'src/renderer/src/i18n')

const cache = new Map()
function loadTs(file) {
  const full = file.endsWith('.ts') ? file : `${file}.ts`
  if (cache.has(full)) return cache.get(full).exports
  const code = ts.transpileModule(readFileSync(full, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const mod = { exports: {} }
  cache.set(full, mod)
  const localRequire = (spec) => {
    if (spec === 'react') return { useCallback: (fn) => fn, useSyncExternalStore: () => {} }
    if (spec.startsWith('.')) return loadTs(resolve(dirname(full), spec))
    return require(spec)
  }
  const sandbox = {
    navigator: { language: 'en-US' },
    localStorage: { getItem: () => null, setItem() {} },
    document: { documentElement: { lang: '' } },
    window: { addEventListener() {} },
  }
  new Function('exports', 'module', 'require', 'navigator', 'localStorage', 'document', 'window', code)(
    mod.exports, mod, localRequire, sandbox.navigator, sandbox.localStorage, sandbox.document, sandbox.window,
  )
  return mod.exports
}

const i18n = loadTs(join(i18nDir, 'index.ts'))
const { connect3Zh } = loadTs(join(i18nDir, 'connect3.ts'))
const baseDicts = ['common', 'chat', 'settings', 'resources', 'storage', 'projects', 'signin', 'live', 'scenarios', 'trace', 'tabs', 'preferences', 'compute', 'layerfs2']
const baseChinese = Object.assign({}, ...baseDicts.map((name) => loadTs(join(i18nDir, name))[Object.keys(loadTs(join(i18nDir, name)))[0]]))

function walk(dir) {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name !== 'i18n') out.push(...walk(full))
    } else if (/\.tsx?$/.test(entry.name)) out.push(full)
  }
  return out
}

function literalTKeys() {
  const keys = new Set()
  for (const file of walk(join(root, 'src/renderer/src'))) {
    const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const collect = (node) => {
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) { keys.add(node.text); return }
      if (ts.isConditionalExpression(node)) { collect(node.whenTrue); collect(node.whenFalse); return }
      if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) collect(node.expression)
    }
    const visit = (node) => {
      if (ts.isCallExpression(node) && node.expression.getText(sf) === 't' && node.arguments[0]) collect(node.arguments[0])
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }
  return [...keys].filter(Boolean)
}

test('connect3Zh adds new keys without shadowing earlier dictionaries', () => {
  for (const key of Object.keys(connect3Zh)) assert.equal(key in baseChinese, false, `duplicate key ${key}`)
})

test('every literal and ternary-branch t() string has a Chinese entry and stays unchanged in English', () => {
  for (const key of literalTKeys()) {
    const zh = i18n.translate('zh-CN', key)
    const en = i18n.translate('en', key)
    assert.ok(typeof zh === 'string' && zh.length > 0)
    assert.ok(key in connect3Zh || key in baseChinese, `missing Chinese entry for ${JSON.stringify(key)}`)
    assert.equal(en, key, `English t() changed ${JSON.stringify(key)} into ${JSON.stringify(en)}`)
  }
})

test('core attribution kinds, Trajectory and identity labels translate unambiguously', () => {
  assert.equal(i18n.translate('zh-CN', 'Trajectory'), '轨迹')
  assert.equal(i18n.translate('en', 'Trajectory'), 'Trajectory')
  assert.equal(i18n.translate('zh-CN', 'Agent'), 'Agent')
  assert.equal(i18n.translate('en', 'Agent'), 'Agent')
  assert.equal(i18n.translate('zh-CN', 'Direct'), '直接归因')
  assert.equal(i18n.translate('zh-CN', 'Reconciled'), '对账关联')
  assert.notEqual(i18n.translate('zh-CN', 'Direct'), i18n.translate('zh-CN', 'Reconciled'))
  assert.equal(i18n.translate('zh-CN', 'Imported'), '已导入')
  assert.equal(i18n.translate('zh-CN', 'Manual'), '人工绑定')
  assert.equal(i18n.translate('zh-CN', 'Unknown'), '未知')
  assert.equal(i18n.translate('en', 'Direct'), 'Direct')
  assert.equal(i18n.translate('en', 'Reconciled'), 'Reconciled')
  assert.equal(i18n.translate('zh-CN', 'Legacy Harness session'), '旧版 Harness Session')
  assert.equal(i18n.translate('zh-CN', 'Imported from DeepSeek Harness'), '从 DeepSeek Harness 导入')
  assert.equal(i18n.translate('zh-CN', 'Legacy dsh-layerfs record'), '旧版 dsh-layerfs 记录')
})

test('Chinese change-kind labels and interpolated CJK spacing stay natural', () => {
  assert.equal(i18n.translate('zh-CN', 'Modified'), '已修改')
  assert.equal(i18n.translate('en', 'Modified'), 'Modified')
  assert.equal(i18n.translate('zh-CN', '{what} unavailable', { what: '此文件夹' }), '此文件夹暂不可用')
  assert.equal(i18n.translate('zh-CN', '{what} unavailable', { what: 'LayerFS 运行时' }), 'LayerFS 运行时暂不可用')
  assert.equal(i18n.translate('zh-CN', 'LayerFS or the host refused access to {what}. Check your permissions or credentials before trying again.', { what: '此文件夹' }), 'LayerFS 或 Host 拒绝访问此文件夹。重试前请检查权限或凭据。')
  assert.equal(i18n.translate('zh-CN', 'Could not read {what}', { what: '此文件夹' }), '无法读取此文件夹')
  assert.equal(i18n.translate('en', 'Could not read {what}', { what: 'this folder' }), 'Could not read this folder')
})

test('connect3Zh placeholders match their source keys and substitute cleanly', () => {
  for (const [key, value] of Object.entries(connect3Zh)) {
    const expected = (key.match(/\{\w+\}/g) ?? []).sort()
    const actual = (value.match(/\{\w+\}/g) ?? []).sort()
    assert.deepEqual(actual, expected, `placeholder mismatch for ${key}`)
    const values = Object.fromEntries(expected.map((token) => [token.slice(1, -1), 'X']))
    const out = i18n.translate('zh-CN', key, values)
    assert.equal(out.includes('{'), false, `unfilled placeholder in ${key}`)
  }
})
