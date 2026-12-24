// For Node: load the cheat state module without the PS5 host. FileSystem keeps its files in
// memory (globalThis.__cheatsFs) so a test can read back what the module saved or installed;
// React's hooks are inert here because the tests call the plain functions.
const core = `const store = globalThis.__cheatsFs || (globalThis.__cheatsFs = { files: {}, dirs: [] });
export const FileSystem = {
  dataDir: "/data",
  exists: (path) => Object.prototype.hasOwnProperty.call(store.files, path),
  readFile: (path) => { if (!(path in store.files)) throw new Error("ENOENT: " + path); return store.files[path]; },
  readDir: () => [],
  mkdir: (path) => { store.dirs.push(path); },
  writeFile: (path, text) => { store.files[path] = String(text); },
  rename: (from, to) => { if (!(from in store.files)) throw new Error("ENOENT: " + from); store.files[to] = store.files[from]; delete store.files[from]; }
};
export const Http = {};`;
const reactSource = 'export const useEffect = () => {}; export const useState = (v) => [typeof v === "function" ? v() : v, () => {}];';
const react = 'data:text/javascript,' + encodeURIComponent(reactSource);

export async function resolve(specifier, context, nextResolve) {
  if (specifier === '@ps5-react/core') return { url: 'data:text/javascript,' + encodeURIComponent(core), shortCircuit: true };
  if (specifier === 'react') return { url: react, shortCircuit: true };
  return nextResolve(specifier, context);
}
