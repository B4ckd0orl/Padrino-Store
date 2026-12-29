// reconstructed from the esbuild bundle in eboot.bin

import { features, games, twins } from '../data/catalog.js';
import { HIDDEN } from '../data/curate.js';
import { ratings } from '../data/ratings.js';
import { hltb } from '../data/hltb.js';
import { coverLocal } from '../data/cover-local.js';
import { formats as formatIndex } from '../data/formats.js';
import { formatDate2, formatNumber2, t } from '../i18n/core.js';
import { applyUpdate, loadUpdate } from './catalog-update.js';
import { applyZstdFeed, feedForLaunch } from './zstd-feed.js';
import { formatsOf } from './formats.js';
import { createPageCache } from './page-cache.js';
import { createReleaseCache } from './release-cache.js';
import { getHomebrew, homebrewApps, relatedHomebrew } from './homebrew.js';
import { installedIds } from './installed.js';
import { pausedFilter } from './paused-hosts.js';
import { matchesQuery, queryWords, warmSearchIndex } from './query.js';
import { FileSystem, Image } from '@ps5-react/core';

  var COVER_WIDTH = 440;
  var coverSize = (url) => url.startsWith("https://image.api.playstation.com/") ? url.replace(/([?&]w=)\d+/, `$1${COVER_WIDTH}`) : url;
  // The art a game shows, settled once per entry (C1). A copy the archive.org icon collection
  // keeps has been dark (403) since 2026-10 and every art URL in the catalog pointing at it
  // names that one item, so it leaves both sides of the chain; what nobody chose is derived
  // here instead of shipped in the data: the repository's own cover from a second CDN (jsDelivr
  // mirrors it, the same file), its file when the catalog's art lives elsewhere (the ids
  // data/cover-local.js lists), and Steam's portrait when the entry already names the app id.
  var STORE_RAW = "https://raw.githubusercontent.com/B4ckd0orl/Padrino-Store/main/";
  var STORE_MIRROR = "https://cdn.jsdelivr.net/gh/B4ckd0orl/Padrino-Store@main/";
  var DARK_ART = "archive.org/download/ps4-fpkg-collection-english-icons/";
  // App ids whose portrait Steam does not publish: library_600x900.jpg answers 404 on every
  // CDN for these (checked with GET on 2026-12-28), so the derivation skips them instead of
  // ending a chain with a link known to be dead. An id that gains its portrait later loses
  // nothing but the extra copy; one that loses it costs a failed request, like any link.
  var STEAM_NO_ART = new Set([
    "4435490", "3764200", "3357650", "2427420", "2624870", "1004640", "362830", "3504560", "2852190",
    "2988580", "3280350", "2753970", "2427410", "2001760", "2499860", "3059520", "2523720", "3405690",
    "2353060", "3500390", "2331020", "2479650", "3542590", "3472040", "3717070", "1969370", "3286930",
    "3454980", "2300120", "3681010", "1538550", "3328180", "3768760", "4384550", "3595230"
  ]);
  var localCovers = new Set(coverLocal);
  var steamApp = (url) => url ? /\/steam\/apps\/(\d+)\//.exec(url)?.[1] : null;
  function settleArt(game) {
    const art = game.art;
    const dark = (url) => !url || url.includes(DARK_ART);
    const primary = dark(art.cover) ? null : coverSize(art.cover);
    const seen = new Set(primary ? [primary] : []);
    const chain = [];
    const add = (url) => {
      if (!url || dark(url) || seen.has(url)) return;
      seen.add(url);
      chain.push(url);
      // A copy the repository hosts brings its jsDelivr twin with it: the same bytes from a second
      // CDN, tried before any different art is (the rule the primary has always had, now on every
      // copy the derivation adds, so one host's outage never costs a game its whole chain).
      const twin = url.startsWith(STORE_RAW) ? STORE_MIRROR + url.slice(STORE_RAW.length) : null;
      if (twin && !seen.has(twin)) {
        seen.add(twin);
        chain.push(twin);
      }
    };
    // The primary's exact copy goes first: when the repository's own host fails, the same bytes
    // come from the mirror before any different art is tried.
    if (primary?.startsWith(STORE_RAW)) add(STORE_MIRROR + primary.slice(STORE_RAW.length));
    const own = `${STORE_RAW}covers/${game.id}.jpg`;
    if (localCovers.has(game.id) && primary !== own) add(own);
    for (const url of art.coverFallbacks ?? []) add(coverSize(url));
    // Steam's portrait last: some URL of the entry (its art or its hero) names the app, and the
    // cover-shaped file Steam serves for it is not the header.jpg the catalog often holds.
    const app = [primary, ...chain, art.hero, art.logo].map(steamApp).find((id) => id && !STEAM_NO_ART.has(id));
    if (app) add(`https://cdn.cloudflare.steamstatic.com/steam/apps/${app}/library_600x900.jpg`);
    // The hero after every cover-shaped copy: a wide banner cropped to the card is still the game,
    // while the next failure down is the title box. 851 listed games have no second copy at all and
    // name a hero, so this is the chain's last link for them (2026-12-29). The store's width goes
    // on it like on any other PlayStation URL, which is what the cover chain's test checks.
    if (art.hero) add(coverSize(art.hero));
    // A primary that cannot answer leaves the first live copy in its place, so a game whose only
    // art was dark keeps showing art rather than its title.
    art.cover = primary ?? chain.shift() ?? null;
    art.coverFallbacks = chain;
  }
  // An update kept by the last launch applies here, before anything is made of the lists; one that
  // fails a check leaves the build's own catalog.
  var updated = (() => {
    try {
      const update = loadUpdate();
      return update ? applyUpdate(update, games, twins) : /* @__PURE__ */ new Map();
    } catch (error2) {
      console.log(`[catalog-update] not applied: ${error2.message}`);
      return /* @__PURE__ */ new Map();
    }
  })();
  var dataFileText = (path) => {
    if (!updated.has(path)) return FileSystem.readFile(`/app0/${path}`);
    const text = updated.get(path);
    if (text === null) throw new Error("removed by the catalog update");
    return text;
  };
  // The community ZSTD catalog kept by the last launch joins its rows to each game's release file
  // here, adds the games it names that the build lacks and marks a game with a live ZSTD row, all
  // before any list is made; without one on disk the snapshot this build ships with is used, and a
  // feed that failed its checks leaves the catalog the build's own.
  var appliedFeed = null;
  try {
    const feed = feedForLaunch();
    applyZstdFeed(feed, games, twins, dataFileText, updated);
    // The generated of the feed those rows came from: what the lists hold now, so a merge of the
    // same feed later has nothing to change (mergeZstdNow below).
    appliedFeed = feed?.generated ?? null;
  } catch (error2) {
    console.log(`[zstd-feed] not applied: ${error2.message}`);
  }
  var releaseCache = createReleaseCache(dataFileText);
  var pageCache = createPageCache(dataFileText);
  // A feed fetched while the store runs joins this session's lists: its rows are written, its games
  // added and marked, and the caches over those files are made again so every screen reads what was
  // just merged. A game the feed adds here gets what the launch gave every game before any list was
  // made — the entry getters its own page reads through, its platforms for the badge on its card,
  // its place in the lookups. A feed with nothing new changes nothing: null, and no list is redrawn.
  function mergeZstdNow() {
    try {
      const feed = feedForLaunch();
      // The feed the lists already hold (the boot's snapshot or an earlier merge): its rows are
      // in the games already, so the release files — one read per game — are not re-read for
      // nothing. Only a feed kept by a later fetch (state/zstd-feed.js fetchZstdFeed, a 304
      // keeps nothing) has something new to apply.
      if (!feed || feed.generated === appliedFeed) return null;
      const counts = applyZstdFeed(feed, games, twins, dataFileText, updated);
      if (counts) appliedFeed = feed.generated;
      if (!counts || !(counts.written || counts.made || counts.flagged)) return null;
      for (const game of games) {
        if (byId.has(game.id)) continue;
        Object.setPrototypeOf(game, Entry);
        game.genres = [...new Set(game.genres.flatMap((genre) => genre.split(" / ")).map((genre) => SYNONYMS[genre] ?? genre))];
        settleArt(game);
        game.platforms = [...new Set(editionsOf(game).map((edition) => edition.platform))].sort();
        byId.set(game.id, game);
        listed.add(game);
        addedOn.set(game, game.added ?? "");
      }
      releaseCache = createReleaseCache(dataFileText);
      pageCache = createPageCache(dataFileText);
      return counts;
    } catch (error2) {
      console.log(`[zstd-feed] not merged: ${error2.message}`);
      return null;
    }
  }
  var NO_PAGE = { about: [], shots: [], summary: "" };
  var hiddenIds = new Set(HIDDEN);
  var isHidden = (game) => hiddenIds.has(game.id);
  var SYNONYMS = {
    "Role Playing Game (RPG)": "RPG",
    "Role Playing Games": "RPG",
    "Role-playing": "RPG",
    Simulator: "Simulation",
    "Driving/Racing": "Racing",
    Sports: "Sport",
    // Genres of a handful of games each, one card under the clearer name.
    "Brain Training": "Educational",
    Quiz: "Educational",
    "Board Game": "Educational"
  };
  var dataFile = (dir2, id) => `data/${dir2}/${encodeURIComponent(id)}.json`;
  var pageOf = (game) => {
    try {
      return pageCache(dataFile("pages", game.id));
    } catch {
      return NO_PAGE;
    }
  };
  var Entry = {
    get releases() {
      try {
        return releaseCache(dataFile("releases", this.id));
      } catch {
        return [];
      }
    },
    get about() {
      return pageOf(this).about;
    },
    get shots() {
      return pageOf(this).shots;
    },
    get shortDescription() {
      return pageOf(this).summary;
    },
    get titleId() {
      return this.id;
    }
  };
  // paused-hosts: a game with providers POPULATED whose hosts are all paused is not offered;
  // an empty or absent providers means the sources live in data/releases/*.json (the PS4
  // pattern), and that file decides. A game with no live source on either side (the catalog's
  // dead links) is hidden from the lists; a work with another playable edition is kept (its
  // button offers it).
  var playable = (game) => game.providers?.length > 0 && !game.providers.every(pausedFilter);
  var playableWorks = new Set([...games, ...twins].filter((game) => playable(game) && game.work != null).map((game) => game.work));
  var liveRelease = (game) => {
    try {
      const live = (source) => !source.unavailableReason && (source.url || source.browserUrl);
      return releaseCache(dataFile("releases", game.id)).some((release) => live(release) || release.parts?.some((part) => part.sources?.some(live)));
    } catch {
      return false;
    }
  };
  // A game still to come (comingSoon) is shown in the lists even before it has a live source.
  var hidden = (game) => !game.comingSoon && !playable(game) && !playableWorks.has(game.work) && !liveRelease(game);
  for (const list of [games, twins])
    for (let index = list.length - 1; index >= 0; index--)
      if (hidden(list[index])) list.splice(index, 1);
  var entries = [...games, ...twins];
  for (const game of entries) {
    Object.setPrototypeOf(game, Entry);
    game.genres = [...new Set(game.genres.flatMap((genre) => genre.split(" / ")).map((genre) => SYNONYMS[genre] ?? genre))];
    settleArt(game);
  }
  var editionsByWork = /* @__PURE__ */ new Map();
  for (const game of entries) if (game.work) editionsByWork.set(game.work, [...editionsByWork.get(game.work) ?? [], game]);
  // The PlayStation Store star rating of a game (data/ratings.js: [stars, ratings]) is made part of the
  // entry here, so the card, the game page, the rating sort and Top Rated all read one value. An
  // edition the store has no rating for takes its work's best-known one (the PS4 and PS5 of a game).
  for (const game of entries) {
    const pair = ratings[game.id] ?? ratings[game.titleId];
    if (pair) [game.stars, game.ratingCount] = pair;
  }
  for (const game of entries) {
    if (game.ratingCount || !game.work) continue;
    const rated = (editionsByWork.get(game.work) ?? []).filter((edition2) => edition2.ratingCount).sort((a, b) => b.ratingCount - a.ratingCount)[0];
    if (rated) [game.stars, game.ratingCount] = [rated.stars, rated.ratingCount];
  }
  // HowLongToBeat's estimate of a game's length (data/hltb.js: [main, 100%, votes] in seconds)
  // joins the entry the same way, so the game page's facts row and the drawer's play-time filter
  // read one value. A game HowLongToBeat has no estimate for keeps none: the filter counts it as
  // "unknown" and the facts row leaves it out.
  for (const game of entries) {
    const estimate = hltb[game.id];
    if (estimate) game.playtime = estimate;
  }
  var listed = new Set(games);
  for (const game of entries) game.platforms = [...new Set(editionsOf(game).map((edition2) => edition2.platform))].sort();
  // When a game reached the catalog ("added", which the importers write from 2026-10-21 on): its own date
  // or its newest edition's, so a PS5 edition added to a PS4 game brings the game back among the new.
  var addedOn = new Map(entries.map((game) => [game, editionsOf(game).reduce((last, edition2) => (edition2.added ?? "") > last ? edition2.added : last, "")]));
  var addedAt = (game) => addedOn.get(game) ?? "";
  function editionsOf(game) {
    return [...editionsByWork.get(game.work) ?? [game]].sort((a, b) => b.platform.localeCompare(a.platform) || Number(listed.has(b)) - Number(listed.has(a)) || a.titleId.localeCompare(b.titleId));
  }
  var genres = [...new Set(games.flatMap((game) => game.genres))].sort();
  var byId = new Map(entries.map((game) => [game.id, game]));
  // A homebrew app's page, download and favorite go through the same lookups as a game's.
  var getGame = (id) => byId.get(id) ?? getHomebrew(id);
  function listedId(id) {
    const game = byId.get(id);
    if (!game || listed.has(game)) return id;
    return editionsOf(game).find((edition2) => listed.has(edition2) && edition2.platform === game.platform)?.id ?? id;
  }
  // A game the console already holds (state/installed.js): its own title id (the entry's getter
  // returns the id itself) or any edition's, so installing a game's PS5 edition marks its PS4
  // entry too. A homebrew app has no editions, only its real title id behind the "hb-" one.
  var isInstalledGame = (game) => {
    const set = installedIds();
    return set.size > 0 && (set.has(game.titleId) || (game.work != null && editionsOf(game).some((edition2) => set.has(edition2.titleId))));
  };
  // Downloads art to the disk cache ahead of the screens that show it. The homebrew icons go first: the
  // Homebrew page shows about twenty at once, from a host that answers in about 400 ms. One call: the
  // engine keeps a single warm list, which each call replaces, and it walks it in order, so the covers
  // the Discover page draws first are put first here. That page opens on "newest" (ui/useSections.js),
  // while the rest of the list keeps the order the app fetches fastest in.
  var SHOWCASE_COVERS = 24;
  function warmCovers() {
    const icons = homebrewApps().map((app) => app.art.cover).filter(Boolean);
    const ranked = sortGames(games, "relevance").filter((game) => game.art.cover);
    // The newest covers first (the Discover page opens on them), then the rest in fetch order.
    // Picked in one pass over the catalog instead of sorting the whole list a second time: that
    // sort was the largest part of this call, which runs on the render thread right after startup
    // (2026-12-28). The dates are zero-padded ISO, so the string compare is the date compare —
    // the same reading state/catalog.js already gives `added` (addedOn).
    const front = [];
    for (const game of games) {
      if (!game.art.cover) continue;
      const date = game.releaseDate || "";
      let at = front.length;
      while (at > 0 && (front[at - 1].releaseDate || "") < date) at--;
      if (at >= SHOWCASE_COVERS) continue;
      front.splice(at, 0, game);
      if (front.length > SHOWCASE_COVERS) front.pop();
    }
    // One pass over the ranked list instead of two filtered walks of it.
    const showcase = new Set(front);
    const ahead = [], behind = [];
    for (const game of ranked) (showcase.has(game) ? ahead : behind).push(game.art.cover);
    Image.warm([...icons, ...ahead, ...behind]);
    // A game is matched against a haystack built the first time it is matched (state/query.js), which
    // reads its page for the description: build them here, a lot at a time, so the first search does
    // not pay for the whole catalog in one frame. The hidden ones are never searched, so never built.
    warmSearchIndex([...games.filter((game) => !isHidden(game)), ...homebrewApps()]);
  }
  // A game's store rating weighed by how many rated it: the average pulled toward RATING_PRIOR stars by
  // RATING_WEIGHT imagined ratings, so 4.9 stars from 40 people ranks under 4.8 from 70 000. 0 when unrated.
  var RATING_PRIOR = 3.5, RATING_WEIGHT = 500;
  // The fewest ratings a game needs to stand in Top Rated.
  var TOP_RATED_MIN = 200;
  var ratingScore = (game) => game.ratingCount ? (game.stars * game.ratingCount + RATING_PRIOR * RATING_WEIGHT) / (game.ratingCount + RATING_WEIGHT) : 0;
  var SORTS = [
    // New releases first: the library's sort menu opens on it.
    { id: "newest", compare: (a, b) => b.releaseDate.localeCompare(a.releaseDate) },
    // Recently added, the "Recently added" row's library: the games added the same day, newest release first.
    { id: "added", compare: (a, b) => addedAt(b).localeCompare(addedAt(a)) || b.releaseDate.localeCompare(a.releaseDate) },
    // Most popular puts the games Archive.org serves first: the app downloads them fastest.
    { id: "relevance", compare: (a, b) => fromArchive(b) - fromArchive(a) || b.recommendations - a.recommendations },
    // The store's rating first (ratingScore), the Metacritic score for the games the store doesn't rate.
    { id: "rating", compare: (a, b) => ratingScore(b) - ratingScore(a) || (b.metacritic ?? 0) - (a.metacritic ?? 0) },
    { id: "size", compare: (a, b) => (b.sizeGb ?? 0) - (a.sizeGb ?? 0) },
    { id: "title", compare: (a, b) => a.title.localeCompare(b.title) },
    // Installed titles first, the catalog's own order behind them (the sort is stable), pairing
    // with the drawer's hide-installed filter: the same games, brought to the front instead.
    { id: "installed", compare: (a, b) => Number(isInstalledGame(b)) - Number(isInstalledGame(a)) }
  ];
  var sortLabel = (id) => t(`sort.${id}`);
  var sortGames = (list, id) => [...list].sort(SORTS.find((sort) => sort.id === id).compare);
  var fromArchive = (game) => Boolean(game.providers?.includes("archive.org"));
  function showcase(list, count) {
    const first = list.filter(fromArchive);
    return first.length >= count ? first.slice(0, count) : [...first, ...list.filter((game) => !fromArchive(game))].slice(0, count);
  }
  var HOST_NAMES = {
    "padrino cdn": "Padrino CDN",
    padrinoweb: "PadrinoWeb",
    vikingfile: "VikingFile",
    "archive.org": "Archive.org",
    "1fichier": "1fichier",
    "pippo26442999.github": "Pippo mirror",
    datanodes: "DataNodes",
    mediafire: "MediaFire",
    filekeeper: "FileKeeper",
    datavaults: "DataVaults",
    spectrum: "Spectrum",
    buzzheavier: "Buzzheavier",
    gofile: "Gofile",
    rapidgator: "Rapidgator",
    filecrypt: "Filecrypt",
    fileditchfiles: "FileDitch",
    ranoz: "Ranoz",
    transfer: "Transfer.it",
    akirabox: "AkiraBox",
    "link-vault.org": "LinkVault",
    "rootz.so": "Rootz",
    mega: "Mega"
  };
  var MIN_HOST_GAMES = 20;
  var hostCounts = /* @__PURE__ */ new Map();
  for (const game of games) for (const host2 of game.providers ?? []) hostCounts.set(host2, (hostCounts.get(host2) ?? 0) + 1);
  function slug(value) {
    const words = value.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    return words.map((word, i) => i ? word[0].toUpperCase() + word.slice(1) : word).join("");
  }
  var CDN_HOST = "padrino cdn";
  var hosts = [...hostCounts].filter(([host2, count]) => (count >= MIN_HOST_GAMES || host2 === CDN_HOST) && !pausedFilter(host2)).sort((a, b) => (b[0] === CDN_HOST) - (a[0] === CDN_HOST) || b[1] - a[1]).map(([host2]) => ({ value: host2, name: HOST_NAMES[host2] ?? host2 }));
  var onCdn = (game) => Boolean(game.providers?.includes(CDN_HOST));
  var SIZES = [
    { value: "small", label: "filters.size.small", test: (gb) => gb < 10 },
    { value: "medium", label: "filters.size.medium", test: (gb) => gb >= 10 && gb <= 50 },
    { value: "large", label: "filters.size.large", test: (gb) => gb > 50 }
  ];
  var named = (values, namespace) => values.map((value) => ({ value, label: `${namespace}.${slug(value)}`, name: value }));
  var byGames = (values, has) => {
    const counts = new Map(values.map((value) => [value, games.filter((game) => has(game, value)).length]));
    return [...values].sort((a, b) => counts.get(b) - counts.get(a) || a.localeCompare(b));
  };
  var RELEASES = [
    { value: "recent", label: "filters.release.recent", test: (year) => year >= 2024 },
    { value: "current", label: "filters.release.current", test: (year) => year >= 2020 && year <= 2023 },
    { value: "older", label: "filters.release.older", test: (year) => year < 2020 }
  ];
  // HowLongToBeat's own groups for the main story, in seconds (data/hltb.js): the four the
  // drawer's play-time facet offers, which every game with an estimate lands in exactly one of.
  var TIME_GROUPS = [
    { value: "short", test: (seconds) => seconds < 10 * 3600 },
    { value: "medium", test: (seconds) => seconds >= 10 * 3600 && seconds < 30 * 3600 },
    { value: "long", test: (seconds) => seconds >= 30 * 3600 && seconds < 60 * 3600 },
    { value: "huge", test: (seconds) => seconds >= 60 * 3600 }
  ];
  // The region a game or any of its editions carries (2.910 entries name one): the first the
  // group names, computed once for the whole catalog. A game the catalog never recorded — or one
  // named outside these six codes — falls in the facet's "unknown" option, so every game lands
  // in a group.
  var REGION_CODES = ["EUR", "USA", "JPN", "ASIA", "HK", "KOR"];
  var regions = new Map(entries.map((game) => [game, editionsOf(game).map((edition2) => edition2.region).find(Boolean) ?? ""]));
  var regionOf = (game) => regions.get(game) ?? "";
  // The VR a game plays on, from its own entry or any edition's — the same reach the VR facet
  // filters by (FACETS below), so the card's mark and the filter cannot disagree on a game
  // (ui/GameCard.jsx, Fase 10 2026-12-29).
  var vrOf = (game) => editionsOf(game).some((edition2) => edition2.vr?.length > 0);
  var FACETS = [
    {
      key: "platform",
      any: true,
      options: [{ value: "ps5", name: "PS5" }, { value: "ps4", name: "PS4" }],
      has: (game, value) => game.platform === value
    },
    // A source the app downloads by itself, with no CAPTCHA page to pass in a browser.
    { key: "access", options: [{ value: "direct", label: "filters.access.direct" }], has: (game) => Boolean(game.direct) },
    {
      key: "genre",
      options: named(byGames(genres, (game, genre) => game.genres.includes(genre)), "genre"),
      has: (game, value) => game.genres.includes(value)
    },
    { key: "feature", options: named(features, "feature"), has: (game, value) => game.features.includes(value) },
    // The VR headset a game plays on (issue #92): "vr", which tools/vr-games.py writes, on the game or
    // on one of its editions, so a PS4 game whose PS5 edition is for PS VR2 is found by either.
    {
      key: "vr",
      any: true,
      options: [{ value: "psvr", name: "PS VR" }, { value: "psvr2", name: "PS VR2" }],
      has: (game, value) => editionsOf(game).some((edition2) => edition2.vr?.includes(value))
    },
    {
      key: "release",
      any: true,
      options: RELEASES,
      has: (game, value) => game.year != null && RELEASES.find((release) => release.value === value).test(game.year)
    },
    {
      key: "size",
      any: true,
      options: SIZES,
      has: (game, value) => game.sizeGb != null && SIZES.find((size) => size.value === value).test(game.sizeGb)
    },
    // The region the sources ship for (the codes themselves, like the formats' names): a game or
    // an edition's own, or "unknown" where the catalog says nothing the six codes know.
    {
      key: "region",
      any: true,
      options: [
        { value: "EUR", name: "EUR" },
        { value: "USA", name: "USA" },
        { value: "JPN", name: "JPN" },
        { value: "ASIA", name: "ASIA" },
        { value: "HK", name: "HK" },
        { value: "KOR", name: "KOR" },
        { value: "unknown", label: "filters.region.unknown" }
      ],
      has: (game, value) => value === "unknown" ? !REGION_CODES.includes(regionOf(game)) : regionOf(game) === value
    },
    // HowLongToBeat's estimate of the main story's length (data/hltb.js): the four groups above,
    // and "unknown" for the games the site has no estimate for, so every game is in exactly one.
    {
      key: "time",
      any: true,
      options: [
        { value: "short", label: "filters.time.short" },
        { value: "medium", label: "filters.time.medium" },
        { value: "long", label: "filters.time.long" },
        { value: "huge", label: "filters.time.huge" },
        { value: "unknown", label: "filters.time.unknown" }
      ],
      has: (game, value) => {
        const seconds = game.playtime?.[0] ?? 0;
        return value === "unknown" ? seconds <= 0 : seconds > 0 && TIME_GROUPS.find((group) => group.value === value).test(seconds);
      }
    },
    { key: "provider", any: true, options: hosts, has: (game, value) => game.providers?.includes(value) },
    // Games the community ZSTD catalog serves (their rows carry source "zstd-catalog"): one option,
    // its own name, counted from the flag the merge at the top of this file sets.
    { key: "zstd", options: [{ value: "zstd", name: "ZSTD" }], has: (game) => game.zstd === true },
    // The kind of file the sources offer: the two the console installs, the folder image, and the
    // archives. A release's format lives in its own file, which the app reads only when a game opens,
    // so tools/formats-index.mjs writes the groups to data/formats.js for the whole catalog. A game
    // it leaves out says only "binary" (FileKeeper's, mostly): "unknown" until a download tells.
    {
      key: "format",
      any: true,
      options: [
        { value: "pkg", label: "filters.format.pkg" },
        { value: "exfat", label: "filters.format.exfat" },
        { value: "ffpfs", label: "filters.format.ffpfs" },
        { value: "archive", label: "filters.format.archive" },
        { value: "unknown", label: "filters.format.unknown" }
      ],
      has: (game, value) => formatsOfGame(game).includes(value)
    }
  ];
  // A homebrew app is not in data/formats.js, which the catalog owns: its one release says its format.
  // A ZSTD game's files are archives (.rar), which data/formats.js (built before the feed) may not
  // know: the group joins whatever the index says, so the format filter finds it too.
  var formatsOfGame = (game) => {
    const base = formatIndex[game.id] ?? formatsOf(game.homebrew ? game.releases : []);
    return game.zstd && !base.includes("archive") ? [...base, "archive"] : base;
  };
  var facetTitle = (key) => t(`filters.facet.${key}`);
  function optionLabel(option) {
    if (!option.label) return option.name;
    const text = t(option.label);
    return text === option.label ? option.name : text;
  }
  var facetLabel = (key, value) => {
    const option = FACETS.find((facet) => facet.key === key).options.find((candidate) => candidate.value === value);
    return option ? optionLabel(option) : value;
  };
  var genreLabel = (genre) => optionLabel({ label: `genre.${slug(genre)}`, name: genre });
  var featureLabel = (feature) => optionLabel({ label: `feature.${slug(feature)}`, name: feature });
  var NO_FILTERS = { ...Object.fromEntries(FACETS.map((facet) => [facet.key, []])), wishlist: false, hideInstalled: false };
  var activeCount = (filters) => FACETS.reduce((sum, facet) => sum + filters[facet.key].length, Number(filters.wishlist) + Number(Boolean(filters.hideInstalled)));
  var toggleValue = (list, value) => list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
  var passes = (game, facet, picked) => !picked.length || (facet.any ? picked.some((value) => facet.has(game, value)) : picked.every((value) => facet.has(game, value)));
  function matching({ filters, query, wishlist }) {
    const words = queryWords(query);
    // Favorites can hold homebrew apps too; every other list is the game catalog's.
    const pool = filters.wishlist ? [...games, ...homebrewApps()] : games;
    return pool.filter((game) => !isHidden(game) && matchesQuery(game, words) && (!filters.hideInstalled || !isInstalledGame(game)) && FACETS.every((facet) => passes(game, facet, filters[facet.key])) && (!filters.wishlist || wishlist.includes(game.id)));
  }
  var filterGames = (state) => matching(state);
  // Number each facet and corresponding games, but don't re-filter the catalog for every possibility.
  function facetSummary({ filters, query, wishlist }) {
    const counts = Object.fromEntries(FACETS.map((facet) => [
      facet.key, Object.fromEntries(facet.options.map(({ value }) => [value, 0]))
    ]));
    const words = queryWords(query);
    const favorites = filters.wishlist ? new Set(wishlist) : null;
    const pool = favorites ? [...games, ...homebrewApps()] : games;
    let total = 0;
    for (const game of pool) {
      if (isHidden(game)) continue;
      // Like the favorites flag, hide-installed is a filter over the whole list: the games it
      // takes out count in neither the total nor any facet beside it.
      if (filters.hideInstalled && isInstalledGame(game)) continue;
      if (!matchesQuery(game, words)) continue;
      if (favorites && !favorites.has(game.id)) continue;
      // A failed OR facet can be ignored for its own counts; an AND facet cannot.
      let failed = -1;
      for (let index = 0; index < FACETS.length; index++) {
        const facet = FACETS[index];
        if (passes(game, facet, filters[facet.key])) continue;
        if (failed !== -1) { failed = -2; break; }
        failed = index;
      }
      if (failed === -2) continue;
      if (failed === -1) total++;
      for (let index = 0; index < FACETS.length; index++) {
        const facet = FACETS[index];
        if (failed !== -1 && (failed !== index || !facet.any)) continue;
        const values = counts[facet.key];
        for (const { value } of facet.options)
          if (facet.has(game, value)) values[value]++;
      }
    }
    return { total, counts };
  }
  var summaryOf = (game) => game.about.find((text) => text.length > 80 && text !== text.toUpperCase()) ?? game.shortDescription;
  function relatedGames(game, limit = 6) {
    if (game.homebrew) return relatedHomebrew(game, limit);
    const shared = (other) => other.genres.filter((genre) => game.genres.includes(genre)).length;
    return games.filter((other) => other.id !== game.id && !isHidden(other) && shared(other) > 0).sort((a, b) => shared(b) - shared(a) || b.recommendations - a.recommendations).slice(0, limit);
  }
  var formatDate3 = (iso) => iso ? formatDate2(iso) : "\u2014";
  function formatCount(n) {
    const short = (value) => formatNumber2(value, { maximumFractionDigits: 1 });
    if (n >= 1e6) return t("units.millions", { n: short(n / 1e6) });
    if (n >= 1e3) return t("units.thousands", { n: short(n / 1e3) });
    return formatNumber2(n);
  }

export { CDN_HOST, FACETS, NO_FILTERS, SORTS, TOP_RATED_MIN, activeCount, addedAt, editionsOf, facetLabel, facetSummary, facetTitle, featureLabel, filterGames, formatCount, formatDate3, fromArchive, genreLabel, genres, getGame, isHidden, isInstalledGame, listedId, mergeZstdNow, onCdn, optionLabel, ratingScore, regionOf, relatedGames, showcase, sortGames, sortLabel, summaryOf, toggleValue, vrOf, warmCovers };
