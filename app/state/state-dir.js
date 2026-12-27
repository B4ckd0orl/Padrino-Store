// Where the app keeps what it has to remember between launches: settings, the queue, the catalog
// update, the feed.
//
// The framework's FileSystem.dataDir is /download0, and on a title installed as an exFAT image that
// is a fixed-size image of a few hundred MiB that also holds the app itself. Filling it is what put
// "No space left on device" under people's settings, with hundreds of GB free on their own drive.
// /data/ps5-react/<title> is the console's own storage - where the crash log already goes, and where
// the cached artwork was moved for the same reason.
//
// The old location is still read: a title that has been running keeps its settings where they are,
// and only a fresh save has to go somewhere else.

import { FileSystem } from '@ps5-react/core';

const TITLE = 'PPSA99059';

/** The console's own area for this title: real storage, not the image the app runs from. */
function titleArea() {
  return `/data/ps5-react/${TITLE}`;
}

/** Where state is written now. */
function stateDir() {
  return `${titleArea()}/padrino-store`;
}

/** The location earlier versions wrote to, still read so nothing is lost. */
function legacyStateDir() {
  return `${FileSystem.dataDir}/padrino-store`;
}

/** The first of these that holds the file, else where it will be written. */
function readFrom(paths, exists) {
  for (const path of paths) {
    try {
      if (exists(path)) return path;
    } catch {
      // A path we cannot reach is simply not the one holding the file.
    }
  }
  return paths[0];
}

export { legacyStateDir, readFrom, stateDir, titleArea };
