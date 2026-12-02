import ts from 'typescript';
import { readdir, readFile, writeFile, mkdir, mkdtemp, cp, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
const cache = path.join(root, 'node_modules', '.cache');
await mkdir(cache, { recursive: true });
const destination = await mkdtemp(path.join(cache, 'neon-tests-'));
let errors = 0;
async function compile(directory) {
  for (const entry of await readdir(path.join(root, directory), { withFileTypes: true })) {
    const relative = path.join(directory, entry.name);
    if (entry.isDirectory()) { await compile(relative); continue; }
    if (!entry.name.endsWith('.ts')) continue;
    const result = ts.transpileModule(await readFile(path.join(root, relative), 'utf8'), {
      fileName: relative, reportDiagnostics: true,
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, isolatedModules: true },
    });
    for (const diagnostic of result.diagnostics ?? []) {
      if (diagnostic.category === ts.DiagnosticCategory.Error) {
        errors++;
        console.error(relative, ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
      }
    }
    const output = path.join(destination, relative.replace(/\.ts$/, '.js'));
    await mkdir(path.dirname(output), { recursive: true });
    await writeFile(output, result.outputText);
  }
}
try {
  await compile('src');
  if (errors) throw new Error(`${errors} TypeScript syntax errors`);
  await writeFile(path.join(destination, 'package.json'), '{"type":"module"}');
  await cp(path.join(root, 'tests'), path.join(destination, 'tests'), { recursive: true });
  const result = spawnSync(process.execPath, ['--test', path.join(destination, 'tests', 'runtime.mjs')], {
    cwd: root, stdio: 'inherit',
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  await rm(destination, { recursive: true, force: true });
}
