import { File, FileMode } from 'expo-file-system';

import { readExport } from '../core/import.ts';
import { saveImported } from './store.ts';

const CHUNK = 1_048_576;

export type ImportResult = { found: number; added: number };

export async function importFile(onProgress: (share: number) => void): Promise<ImportResult | null> {
  const picked = await File.pickFileAsync();
  if (picked.canceled) return null;
  const file = picked.result;
  try {
    const runs = await readExport(chunksOf(file, onProgress));
    return { found: runs.length, added: saveImported(runs) };
  } finally {
    if (file.exists) file.delete();
  }
}

async function* chunksOf(file: File, onProgress: (share: number) => void) {
  const handle = file.open(FileMode.ReadOnly);
  try {
    const total = handle.size ?? 0;
    let done = 0;
    while (done < total) {
      const chunk = await handle.readBytes(CHUNK);
      if (!chunk.length) return;
      done += chunk.length;
      yield chunk;
      onProgress(done / total);
    }
  } finally {
    handle.close();
  }
}
