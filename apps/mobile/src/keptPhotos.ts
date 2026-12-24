// Copies of the photos she chose, kept on this phone so coming back shows them: the picker's own files
// are temporary. Only a copy's NAME is saved with her answers, because the app's folder moves when the
// app is updated. Nothing here ever leaves the phone (owner, 13 Nov 2026).
async function native() {
  const { File, Directory, Paths } = await import('expo-file-system');
  return { File, directory: new Directory(Paths.document, 'dw-journey-photos') };
}

export function photoFiles(load: typeof native = native) {
  return {
    /** Copies a picked photo into the app's own folder and returns the copy's address. */
    async keep(uri: string, name: string): Promise<string> {
      const { File, directory } = await load();
      directory.create({ intermediates: true, idempotent: true });
      const copy = new File(directory, name);
      await new File(uri).copy(copy);
      return copy.uri;
    },
    /** Where a kept copy is now; null when this phone does not have it. */
    async uri(name: string): Promise<string | null> {
      const { File, directory } = await load();
      const copy = new File(directory, name);
      return copy.exists ? copy.uri : null;
    },
    async remove(name: string): Promise<void> {
      const { File, directory } = await load();
      const copy = new File(directory, name);
      if (copy.exists) copy.delete();
    },
    async clear(): Promise<void> {
      const { directory } = await load();
      if (directory.exists) directory.delete();
    },
  };
}
export const phonePhotos = photoFiles();
