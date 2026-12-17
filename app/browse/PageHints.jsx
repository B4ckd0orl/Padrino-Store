// reconstructed from the esbuild bundle in eboot.bin

import { useNavState } from '../state/nav.jsx';
import { HINT, useHints } from '../ui/Legend.jsx';
import { useListView } from './Catalog.jsx';
import { useFocus } from '@ps5-react/core';

  var CATALOG = [HINT.select, { button: "triangle", label: "hints.filters" }, HINT.favorite, HINT.top, HINT.sections];
  // The L3 hint names the view it switches to, so it flips with the catalog's own state
  // (browse/Catalog.jsx). Constant arrays: useHints keys its effect on the array's identity.
  var CATALOG_GRID = [...CATALOG, HINT.list];
  var CATALOG_LIST = [...CATALOG, HINT.grid];
  var CARDS = [HINT.select, HINT.favorite, HINT.top, HINT.sections];
  function hintsFor(key, list) {
    if (/^(card|catalog|chip):/.test(key)) return list ? CATALOG_LIST : CATALOG_GRID;
    if (/^(popular|recent|continue):/.test(key) && !key.endsWith(":all")) return CARDS;
    return null;
  }
  function PageHints() {
    const { focusedKey: focusedKey2 } = useFocus();
    const shown = useNavState().top.name === "browse";
    const list = useListView();
    useHints(shown ? hintsFor(focusedKey2 ?? "", list) : null);
    return null;
  }

export { PageHints };
