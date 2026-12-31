import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const componentsDir = join(root, 'src/renderer/src/components')

function walk(dir, skipUi = true) {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (skipUi && entry.name === 'ui') continue
      out.push(...walk(full, skipUi))
    } else if (full.endsWith('.tsx')) out.push(full)
  }
  return out
}

const tagOf = (name) => (ts.isIdentifier(name) ? name.text : ts.isPropertyAccessExpression(name) ? name.name.text : name.getText())

function auditFile(file) {
  const src = readFileSync(file, 'utf8')
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const issues = []
  const stack = []
  function visit(node) {
    let pushed = false
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const open = ts.isJsxElement(node) ? node.openingElement : node
      const tag = tagOf(open.tagName)
      const ancestors = new Set(stack)
      const has = (...names) => names.some((name) => ancestors.has(name))
      const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1
      const attrs = {}
      for (const attr of open.attributes.properties) {
        if (ts.isJsxAttribute(attr)) attrs[attr.name.getText(sf)] = attr.initializer ? attr.initializer.getText(sf) : true
      }
      if (tag === 'DropdownMenuItem' && !has('DropdownMenuGroup', 'DropdownMenuRadioGroup')) issues.push(`${line}: DropdownMenuItem outside Group`)
      if (tag === 'DropdownMenuRadioItem' && !has('DropdownMenuRadioGroup')) issues.push(`${line}: DropdownMenuRadioItem outside RadioGroup`)
      if (tag === 'SelectItem' && !has('SelectGroup')) issues.push(`${line}: SelectItem outside SelectGroup`)
      if (tag === 'TabsTrigger' && !has('TabsList')) issues.push(`${line}: TabsTrigger outside TabsList`)
      if (tag === 'DialogContent' || tag === 'AlertDialogContent' || tag === 'SheetContent') {
        const text = node.getText(sf)
        const prefix = tag === 'DialogContent' ? 'Dialog' : tag === 'AlertDialogContent' ? 'AlertDialog' : 'Sheet'
        const viaHeader = text.includes('<SheetHeader') || text.includes('Header />') || text.includes('<ModalHeader')
        if (!text.includes(`<${prefix}Title`) && !viaHeader) issues.push(`${line}: ${tag} missing ${prefix}Title`)
        if (!text.includes(`<${prefix}Description`) && !viaHeader) issues.push(`${line}: ${tag} missing ${prefix}Description`)
      }
      if (tag === 'Avatar') {
        const imported = sf.statements.some((s) => ts.isImportDeclaration(s)
          && s.moduleSpecifier.text === '@/components/ui/avatar'
          && s.importClause?.namedBindings
          && ts.isNamedImports(s.importClause.namedBindings)
          && s.importClause.namedBindings.elements.some((el) => el.name.text === 'Avatar'))
        if (imported && !node.getText(sf).includes('<AvatarFallback')) issues.push(`${line}: Avatar missing AvatarFallback`)
      }
      if (attrs.role === '"alertdialog"') issues.push(`${line}: literal role="alertdialog" instead of AlertDialog`)
      if (attrs.role === '"alert"') issues.push(`${line}: literal role="alert" instead of Alert or FieldError`)
      stack.push(tag)
      pushed = true
    }
    ts.forEachChild(node, visit)
    if (pushed) stack.pop()
  }
  visit(sf)
  const raw = src.match(/\b(?:bg|text|border|from|to|via)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d{2,3}\b/g)
  if (raw) issues.push(`raw Tailwind palette: ${[...new Set(raw)].join(', ')}`)
  const spacing = src.match(/\bspace-[xy]-[\w\[\]./-]+/g)
  if (spacing) issues.push(`space-x/y instead of gap: ${[...new Set(spacing)].join(', ')}`)
  return issues.map((issue) => `${relative(root, file)}:${issue}`)
}

test('business components follow shadcn composition, token colour and spacing rules', () => {
  const issues = walk(componentsDir).flatMap(auditFile)
  assert.deepEqual(issues, [])
})

test('pages rendered inside App <main> use flex-1 height chain rather than h-svh', () => {
  const files = [
    'projects/project-view.tsx',
    'projects/projects-home.tsx',
    'activity/activity-page.tsx',
    'compute/compute-page.tsx',
    'storage/storage-page.tsx',
    'chat/chat-home.tsx',
    'sessions/session-page.tsx',
    'settings/settings-dialog.tsx',
  ]
  for (const rel of files) {
    const text = readFileSync(join(componentsDir, rel), 'utf8')
    assert.equal(text.includes('h-svh'), false, `${rel} must not use h-svh inside <main>`)
  }
})

test('settings dialogs and status chips use shared shadcn and non-colour-only status primitives', () => {
  for (const rel of ['settings/parts.tsx', 'settings/settings-dialog.tsx']) {
    const text = readFileSync(join(componentsDir, rel), 'utf8')
    assert.equal(/from ['"]radix-ui['"]/.test(text), false, `${rel} must use @/components/ui Dialog primitives`)
  }
  const chip = readFileSync(join(componentsDir, 'state-chip.tsx'), 'utf8')
  assert.ok(chip.includes('icon=') && chip.includes('live={false}'), 'StateChip shows an icon and words without pulsing dots')
  const badge = readFileSync(join(componentsDir, 'shared/attribution-badge.tsx'), 'utf8')
  for (const kind of ['direct', 'reconciled', 'imported', 'manual', 'unknown']) assert.ok(badge.includes(`${kind}:`), `AttributionBadge handles ${kind}`)
})

test('mx-auto max-width containers stretch w-full and align PageHeader gutters by workspace container', () => {
  const offenders = []
  for (const file of walk(componentsDir)) {
    const src = readFileSync(file, 'utf8')
    const classes = [...src.matchAll(/className="([^"]*mx-auto[^"]*max-w-[^"]*)"/g)].map((m) => m[1])
    for (const cls of classes) {
      if (!/(?:^|\s)w-full(?:\s|$)/.test(cls)) offenders.push(`${relative(root, file)}: missing w-full in "${cls}"`)
      if (cls.includes('sm:px-')) offenders.push(`${relative(root, file)}: viewport sm:px instead of workspace gutter in "${cls}"`)
    }
  }
  assert.deepEqual(offenders, [])

  const headerBodyFiles = [
    'compute/compute-page.tsx',
    'storage/storage-page.tsx',
    'sessions/session-page.tsx',
    'projects/projects-home.tsx',
    'activity/activity-page.tsx',
    'settings/settings-dialog.tsx',
  ]
  for (const rel of headerBodyFiles) {
    const src = readFileSync(join(componentsDir, rel), 'utf8')
    for (const m of src.matchAll(/className="([^"]*mx-auto[^"]*max-w-[^"]*)"/g)) {
      assert.ok(m[1].includes('px-6') && m[1].includes('@min-[56rem]/workspace:px-8'), `${rel} gutter matches PageHeader: ${m[1]}`)
    }
  }
})

test('skip link preserves hash route and targets a focusable main landmark', () => {
  const app = readFileSync(join(root, 'src/renderer/src/App.tsx'), 'utf8')
  assert.ok(app.includes('href="#main-content"'), 'skip link points at main-content')
  assert.ok(app.includes('event.preventDefault()'), 'skip link prevents hash navigation')
  assert.ok(app.includes('id="main-content"') && app.includes('tabIndex={-1}'), 'main landmark has matching id and tabindex -1')
})

test('flat primary button theme keeps a token focus-visible outline ring outside box-shadow', () => {
  const theme = readFileSync(join(root, 'src/renderer/src/cindy-theme.css'), 'utf8')
  assert.match(theme, /:root \.btn-primary:focus-visible\s*\{\s*outline:\s*2px solid var\(--ring\);\s*outline-offset:\s*2px;\s*\}/)
})

test('pressed shadow token is a valid box-shadow list item so Input ring-3 is not invalidated', () => {
  const tokens = readFileSync(join(root, 'src/renderer/src/tokens.css'), 'utf8')
  assert.doesNotMatch(tokens, /--pressed:\s*none\s*;/)
  assert.match(tokens, /--pressed:\s*0 0 (?:transparent|#0000);/)
})

test('unresolved LayerFS commands use the shared sans-label / mono-command component everywhere', () => {
  const users = [
    'storage/store-card.tsx',
    'storage/operations.tsx',
    'storage/store-page.tsx',
    'compute/compute-page.tsx',
    'compute/machine-page.tsx',
    'compute/machine-sandboxes.tsx',
    'projects/store-banner.tsx',
    'projects/sandbox-tiles.tsx',
  ]
  for (const rel of users) {
    const src = readFileSync(join(componentsDir, rel), 'utf8')
    assert.ok(src.includes('<UnresolvedCalls'), `${rel} renders UnresolvedCalls`)
    assert.equal(src.includes('see {status} · clear: {clear}'), false, `${rel} no longer concatenates labels into mono text`)
  }
})
