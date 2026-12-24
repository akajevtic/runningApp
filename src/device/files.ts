import { Directory, File, Paths } from 'expo-file-system';
import { Share } from 'react-native';

import { restoreBackup, writeBackup, type Restored } from './store.ts';

const pathOf = (file: File) => decodeURIComponent(file.uri.replace('file://', ''));

function emptyFile(name: string): File {
  const folder = new Directory(Paths.cache, 'share');
  if (folder.exists) folder.delete();
  folder.create();
  return new File(folder, name);
}

export async function shareBackup(day: string): Promise<void> {
  const file = emptyFile(`running-backup-${day}.db`);
  writeBackup(pathOf(file));
  await Share.share({ url: file.uri });
}

export async function shareGpx(day: string, gpx: string): Promise<void> {
  const file = emptyFile(`run-${day}.gpx`);
  await file.write(gpx);
  await Share.share({ url: file.uri });
}

export async function pickBackup(): Promise<Restored | null> {
  const picked = await File.pickFileAsync();
  if (picked.canceled) return null;
  const file = picked.result;
  try {
    return restoreBackup(pathOf(file));
  } finally {
    if (file.exists) file.delete();
  }
}
