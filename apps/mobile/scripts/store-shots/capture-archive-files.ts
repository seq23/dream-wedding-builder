// Used only by the store picture capture (metro.config.js, DW_STORE_CAPTURE=1): the web build
// has no phone file system, so a downloaded kit counts as present. Never in a phone build.
import type { ArchiveFiles, ArchiveRecord } from '../../src/billing/archiveFiles';
export type { ArchiveFiles, ArchiveRecord };
export function archiveFiles(): ArchiveFiles {
  return {
    write: async (id, bytes) => ({ id, byteLength: bytes.length, sha256: '0'.repeat(64) }),
    has: async () => true,
    uri: async () => null,
    clear: async () => {},
  };
}
export const phoneArchives = archiveFiles();
