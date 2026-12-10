// Builds the models with Blender (headless), then meshopt-compresses them into public/models.
// Meshopt (EXT_meshopt_compression) is about as small as Draco here, but its decoder is ~30 KB with the
// wasm inlined and bundled into the world chunk: no separate decoder download, no worker start-up.
// Usage: npm run models:build            (set BLENDER=path\to\blender.exe if not auto-detected)
//        npm run models:build -- --compress-only
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, dedup, prune, weld, textureCompress, simplifyPrimitive } from '@gltf-transform/functions';
import sharp from 'sharp';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'assets-src', 'export');
const out = join(root, 'public', 'models');
mkdirSync(out, { recursive: true });

function findBlender() {
  if (process.env.BLENDER) return process.env.BLENDER;
  const base = 'C:\\Program Files\\Blender Foundation';
  if (existsSync(base)) {
    const versions = readdirSync(base).sort().reverse();
    for (const v of versions) {
      const exe = join(base, v, 'blender.exe');
      if (existsSync(exe)) return exe;
    }
  }
  return 'blender';
}

if (!process.argv.includes('--compress-only')) {
  const blender = findBlender();
  console.log('Blender:', blender);
  const r = spawnSync(blender, ['--background', '--python', join(root, 'assets-src', 'build_models.py')], { encoding: 'utf8' });
  const log = (r.stdout || '') + (r.stderr || '');
  console.log(log.split('\n').filter((l) => /ASSET|MODELS DONE|Error|Traceback|File "/.test(l)).join('\n'));
  if (r.status !== 0 || !log.includes('MODELS DONE')) {
    console.error(log.slice(-3000));
    process.exit(1);
  }
}

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

let total = 0;
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
for (const f of readdirSync(src).filter((n) => n.endsWith('.glb') && (!only || n === only))) {
  const doc = await io.read(join(src, f));
  // Keep node names and hierarchy intact (lid, door, flag, screens are animated by name).
  // Quantization folds an offset and scale into the transform of the node holding each mesh, which
  // moves that node's pivot (the box lid then swings around its centre instead of its hinge). It
  // leaves parent nodes alone, so give every mesh its own child node and let that one absorb it.
  // The child keeps the name as a prefix, so name checks like /_Screen/ still match.
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    node.addChild(doc.createNode(`${node.getName()}_geo`).setMesh(mesh));
    node.setMesh(null);
  }
  if (f === 'room.glb') {
    // Smooth normals stay (bevels and round things are shaded smoothly). UVs are only needed where a
    // texture is drawn: textured materials, the live screens and the bamboo blind.
    for (const mesh of doc.getRoot().listMeshes()) {
      const named = /_Screen|Sudare/.test(mesh.getName());
      for (const prim of mesh.listPrimitives()) {
        const textured = Boolean(prim.getMaterial()?.getBaseColorTexture());
        if (!named && !textured) prim.setAttribute('TEXCOORD_0', null);
      }
    }
    await doc.transform(weld());
    // Smaller download: drop triangles that do not move a surface by more than 1.5 mm (flat areas,
    // over-smooth bevels). The limit is in metres because the simplifier measures error relative to
    // the whole mesh, and one mesh can hold both a 140 m road and a 6 cm can. The clouds are
    // hundreds of metres away, so they lose half.
    for (const mesh of doc.getRoot().listMeshes()) {
      if (/_Screen|Sudare/.test(mesh.getName())) continue;
      const cloud = /^Clouds/.test(mesh.getName());
      for (const prim of mesh.listPrimitives()) {
        const pos = prim.getAttribute('POSITION');
        const lo = pos.getMin([]);
        const size = Math.max(...pos.getMax([]).map((v, i) => v - lo[i]));
        simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ...(cloud ? { ratio: 0.5, error: 0.05 } : { ratio: 0, error: Math.min(0.001, 0.0015 / size), lockBorder: true }) });
      }
    }
    // Poly Haven textures as WebP: indoors (seen up close) at 512, outdoor ground and stone at 256
    await doc.transform(
      textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [256, 256], quality: 75, pattern: /stone|grass|soil|gravel|roof|bark/ }),
      textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 75, pattern: /tatami|hinoki|cedar_planks|plaster/ }),
    );
  }
  await doc.transform(dedup(), prune({ keepLeaves: true, keepAttributes: false }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizeColor: 8 }));
  await io.write(join(out, f), doc);
  const a = statSync(join(src, f)).size;
  const b = statSync(join(out, f)).size;
  total += b;
  const tris = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + (p.getIndices()?.getCount() ?? 0) / 3, 0);
  console.log(`${f.padEnd(16)} ${String(tris).padStart(6)} tris  ${(a / 1024).toFixed(1).padStart(7)} KB -> ${(b / 1024).toFixed(1).padStart(6)} KB`);
}
console.log(`Total model payload: ${(total / 1024).toFixed(1)} KB`);
