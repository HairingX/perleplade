/** The collection, kept in the browser's database on this device. */
import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import type { Design } from './design';

interface Schema extends DBSchema {
  designs: { key: string; value: Design };
}
// Other apps share hairingx.github.io and therefore its databases, so the name must stay unique.
let db: Promise<IDBPDatabase<Schema>> | undefined;
const open = () =>
  (db ??= openDB<Schema>('perleplade', 1, {
    upgrade(d) {
      d.createObjectStore('designs', { keyPath: 'id' });
    },
  }));

export async function allDesigns(): Promise<Design[]> {
  return (await (await open()).getAll('designs')).sort((a, b) => b.updated - a.updated);
}
export async function loadDesign(id: string) {
  return (await open()).get('designs', id);
}
export async function saveDesign(design: Design) {
  await (await open()).put('designs', { ...design, updated: Date.now() });
}
export async function deleteDesign(id: string) {
  await (await open()).delete('designs', id);
}
