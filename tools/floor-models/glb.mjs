// A `.glb` MODEL's OWN HEADER, for the checks that count or measure a kit file without a 3-D library. Node, no dependencies.

import { readFileSync } from 'node:fs';

/** The model at `path`: its JSON chunk as `json`, and its binary chunk, which the JSON's buffer views index, as `bin`. */
export function readGlb(path) {
  const bytes = readFileSync(path);
  const end = 20 + bytes.readUInt32LE(12);

  return { json: JSON.parse(bytes.subarray(20, end).toString('utf8')), bin: bytes.subarray(end + 8) };
}

/** How many primitives the model at `path` is drawn in: a mesh's, once for each node that draws it. */
export function primitivesIn(path) {
  const { nodes, meshes } = readGlb(path).json;

  return nodes.filter((n) => n.mesh !== undefined).reduce((sum, n) => sum + meshes[n.mesh].primitives.length, 0);
}
