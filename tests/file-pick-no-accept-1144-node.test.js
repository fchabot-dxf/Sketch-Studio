// tests/file-pick-no-accept-1144-node.test.js — TASK 1144: the <input type=file> fallback of browserFileSeam.open sets NO `accept` (iOS turns an
// unknown extension / MIME type into a type filter that greys out every file), so every file is pickable; each caller then refuses a wrong file plainly.
// Run through the kit's file chooser (override 15), which is the real <input> path (the kit has no showOpenFilePicker).
import assert from 'node:assert';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { open } from './helpers/node-app.js';
const { browserFileSeam, parseProjectFile, ProjectFileError, PROJECT_FILE_PICK, IMPORT_FILE_PICK } = await import('#ui/project-file.js');
const { MESH_FILE_PICK } = await import('../apps/shaper/src/mesh-formats.js');

const app = await open({ host: 'shaper', sidebar: true });
try {
  const doc = app.document;
  const pick = async (spec, file) => {
    const p = browserFileSeam.open(spec);
    await app.waitFor(() => app.hasFileChooser(), 'the file chooser to open');
    const inputs = [...doc.querySelectorAll('input[type="file"]')];
    assert.strictEqual(inputs.length, 1, 'one file input is attached while the chooser is open');
    assert.strictEqual(inputs[0].hasAttribute('accept'), false, 'the file input has no accept attribute (spec ' + spec.description + ')');
    app.chooseFile(file);
    const out = await p;
    assert.strictEqual(doc.querySelectorAll('input[type="file"]').length, 0, 'the input is removed after the pick');
    return out;
  };
  for (const spec of [PROJECT_FILE_PICK, IMPORT_FILE_PICK, MESH_FILE_PICK]) await pick(spec, { name: 'x.bin', text: 'x' });
  console.log('no accept on any of the three picks: ok');

  // a .txt as a mesh: the mesh open's plain refusal, the design unchanged
  const shapes = app.state.shapes.length;
  const p = app.stl.pickAndOpen();
  await app.waitFor(() => app.hasFileChooser(), 'the mesh chooser');
  app.chooseFile({ name: 'notes.txt', text: 'hello' });
  const r = await p;
  assert.deepStrictEqual([r.ok, r.message], [false, 'notes.txt is not a file Shaper can open: it opens 3D meshes in STL, OBJ and 3MF files.'], 'a .txt as a mesh: refused, plainly');
  assert.strictEqual(app.state.shapes.length, shapes, 'the design is unchanged');

  // a .stl as a project: the project open's refusal (the call document-buffer-core readFile makes on a picked file)
  const f = await pick(PROJECT_FILE_PICK, { name: 'part.stl', text: 'solid cube\nendsolid cube\n' });
  assert.throws(() => parseProjectFile(f.text), (e) => e instanceof ProjectFileError && e.message === 'This is not a Sketch Studio project file (it is not valid JSON).', 'a .stl as a project: ProjectFileError, plain');

  // a .png as SVG: the Import menu entry shows the import's refusal in Shaper's status line and adds nothing
  app.press(doc.querySelector('.sk-sidebar-btn')); await app.pause(50);
  const before = doc.querySelectorAll('#design-canvas .shape-elem').length;
  app.press(doc.querySelector('[data-action="import-file"]'));
  await app.waitFor(() => app.hasFileChooser(), 'the import chooser');
  app.chooseFile({ name: 'photo.png', text: '\u0089PNG\r\n\u001a\n' });
  await app.waitFor(() => doc.getElementById('group-status') && doc.getElementById('group-status').textContent, 'the import status line');
  assert.match(doc.getElementById('group-status').textContent, /^Import failed: /, 'a refusal, not a crash');
  console.log('png as SVG refusal:', doc.getElementById('group-status').textContent);
  assert.strictEqual(doc.querySelectorAll('#design-canvas .shape-elem').length, before, 'a .png as SVG: nothing imported');
  console.log('wrong files refused: ok');
} finally { await app.close(); }
console.log('file-pick-no-accept-1144-node: ok');
