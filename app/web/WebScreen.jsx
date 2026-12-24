// The "Game sources" screen (sidebar: cloud icon): PS5 games listed live from PSPKG, DLPSGame and
// SuperPSX. A game opens a dialog that reads its page (state/web-games.js) and lists the mirrors it
// offers; a mirror press queues the download at once (state/link-download.js) and it starts in the
// app's Downloads screen (or the PS5's downloads for a package) — no console browser opens. The
// queue reads the page with its own HTTP and, when that mirror cannot be read without a browser,
// tries the row's other mirrors by itself.

import '../assets/Inter-Regular.ttf';
import { useEffect, useState } from 'react';
import { FocusScope, Http, Image, ScrollView, Text, View, motion, useIsFocused } from '@ps5-react/core';
import { fetchDetail, fetchList, siteOf, WEB_SITES } from '../state/web-games.js';
import { enqueueWeb, safeFileName } from '../state/link-download.js';
import { downloadQueue, storageRoots } from '../state/downloads.js';
import { useDownloadRoot } from '../state/download-root.js';
import { usePkgMode } from '../state/pkg-mode.js';
import { useNavActions } from '../state/nav.jsx';
import { useT } from '../i18n/index.js';
import { Button2 } from '../ui/Button.jsx';
import { FocusFrame, FocusRing } from '../ui/FocusRing.jsx';
import { Icon } from '../ui/Icon.jsx';
import { Logo } from '../ui/Logo.jsx';
import { Spinner } from '../ui/Spinner.jsx';
import { colors } from '../ui/colors.js';
import { EASE_OUT } from '../ui/ease.js';
import { HAIRLINE } from '../ui/tokens.js';

var CARD_W = 216;
var COVER_H = 288;

// Kept between visits, so coming back from a game page shows the list at once.
var cache = { site: null, lists: {} };

function Tab({ site, current, count, autoFocus, onPress }) {
  const focused = useIsFocused();
  return (
    <View focusKey={`web:tab:${site.id}`} autoFocus={autoFocus} onPress={onPress} style={() => ({
      position: 'relative', height: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 26, borderRadius: 28,
      backgroundColor: current ? colors.accent : focused ? colors.surface2 : colors.surface,
      borderWidth: 1, borderColor: current ? colors.accent : HAIRLINE,
    })}>
      <FocusRing round="full" />
      <Text style={{ fontFamily: 'Inter-Regular', fontSize: 21, fontWeight: 600, lineHeight: 28, color: current ? colors.accentFg : focused ? colors.fg : colors.muted }}>{site.name}</Text>
      {count > 0 ? <Text style={{ fontFamily: 'Inter-Regular', fontSize: 19, lineHeight: 26, color: current ? '#1a1408b3' : colors.subtle }}>{String(count)}</Text> : null}
    </View>
  );
}

function Tile({ item, siteId, onOpen }) {
  const focused = useIsFocused();
  const site = siteOf(siteId);
  return (
    <View focusKey={`web:card:${siteId}:${item.id}`} onPress={() => onOpen(item)} style={{ width: CARD_W }}>
      <motion.View initial={false} animate={{ y: focused ? -5 : 0 }} transition={{ type: 'tween', duration: 0.2, ease: EASE_OUT }} style={{ position: 'relative', height: COVER_H, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.surface2, borderWidth: 1, borderColor: focused ? '#ffc43d80' : HAIRLINE }}>
        {item.art ? (
          <Image source={{ uri: item.art }} resizeMode="cover" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 18, backgroundColor: '#14204c' }}>
            <Logo compact size={60} />
            <Text style={{ fontFamily: 'Inter-Regular', fontSize: 21, fontWeight: 600, color: colors.fg, textAlign: 'center', lineHeight: 28, numberOfLines: 4, ellipsizeMode: 'tail' }}>{item.title}</Text>
            <Text style={{ fontFamily: 'Inter-Regular', fontSize: 16, letterSpacing: 3, color: colors.accent, lineHeight: 22 }}>{site.name.toUpperCase()}</Text>
          </View>
        )}
        <FocusFrame round="lg" />
      </motion.View>
      <Text style={{ marginTop: 12, fontFamily: 'Inter-Regular', fontSize: 20, fontWeight: 600, lineHeight: 27, numberOfLines: 2, ellipsizeMode: 'tail', color: focused ? colors.fg : '#eef3ffd9' }}>{item.title}</Text>
      {item.meta ? <Text style={{ marginTop: 3, fontFamily: 'Inter-Regular', fontSize: 17, lineHeight: 23, color: colors.subtle }}>{item.meta}</Text> : null}
    </View>
  );
}

function Status({ text, error, retryLabel, onRetry, retryKey, busy }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 26, paddingBottom: 100 }}>
      {busy ? <Spinner /> : <Icon name="alert" size={30} color={colors.subtle} />}
      <Text style={{ width: 900, textAlign: 'center', fontFamily: 'Inter-Regular', fontSize: 23, color: error ? colors.fg : colors.muted, lineHeight: 34, numberOfLines: 3, ellipsizeMode: 'tail' }}>{error || text}</Text>
      {onRetry ? <Button2 variant="secondary" icon="restart" label={retryLabel} focusKey={retryKey} autoFocus onPress={onRetry} /> : null}
    </View>
  );
}

// Every mirror is a download button now: the app resolves the page itself, so the button always
// reads as its host and offers a download.
function hostLabel(host) {
  return host.name;
}

function hostIcon() {
  return 'download';
}

// The mirrors of one file row, FileK first: FileKeeper hands its file to the app without a browser
// check, so the one press that starts downloading at once is also the first button on the row.
function orderedHosts(hosts) {
  const list = Array.isArray(hosts) ? hosts : [];
  const filek = list.filter((host) => host.host === 'filek');
  return filek.concat(list.filter((host) => host.host !== 'filek'));
}

// The game dialog: the page's cover and text on the left, its files and mirrors on the right.
function WebDialog({ state, onClose, onDownload, onOpenDownloads }) {
  const t = useT();
  const { item, siteId, status, post, error, notice } = state;
  const site = siteOf(siteId);
  const ready = status === 'ready' && post;
  const files = ready ? (post.files || []) : [];
  const meta = ready ? [site.name].concat((post.info || []).map((pair) => pair[1])).filter(Boolean).join(' \xB7 ') : site.name;
  const back2 = () => { onClose(); return true; };
  return (
    <FocusScope trap autoFocus onBack={back2} onAction={() => true}>
      <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 55, direction: 'ltr', alignItems: 'center', justifyContent: 'center', backgroundColor: '#04081cf0' }}>
        <motion.View initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'tween', duration: 0.26, ease: EASE_OUT }} style={{ width: 1560, height: 880, flexDirection: 'row', gap: 36, borderRadius: 18, borderWidth: 1, borderColor: '#ffc43d40', backgroundColor: colors.surface, padding: 36 }}>
          <View style={{ width: 312, gap: 18 }}>
            <View style={{ position: 'relative', width: 312, height: 416, borderRadius: 14, overflow: 'hidden', backgroundColor: colors.surface2, borderWidth: 1, borderColor: HAIRLINE }}>
              {ready && post.art ? (
                <Image source={{ uri: post.art }} resizeMode="cover" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
              ) : (
                <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, padding: 24, backgroundColor: '#14204c' }}>
                  <Logo compact size={84} />
                  <Text style={{ fontFamily: 'Inter-Regular', fontSize: 24, fontWeight: 600, color: colors.fg, textAlign: 'center', lineHeight: 32, numberOfLines: 4, ellipsizeMode: 'tail' }}>{ready ? post.title : item.title}</Text>
                  <Text style={{ fontFamily: 'Inter-Regular', fontSize: 17, letterSpacing: 3, color: colors.accent }}>{site.name.toUpperCase()}</Text>
                </View>
              )}
            </View>
            <View style={{ gap: 6, paddingHorizontal: 4 }}>
              <Text style={{ fontFamily: 'Inter-Regular', fontSize: 19, fontWeight: 600, color: colors.accent, lineHeight: 27 }}>{site.name}</Text>
              <Text style={{ fontFamily: 'Inter-Regular', fontSize: 17, color: colors.subtle, lineHeight: 24, numberOfLines: 2, ellipsizeMode: 'tail' }}>{t('web.sourceNote')}</Text>
            </View>
          </View>
          <View style={{ flex: 1, gap: 14 }}>
            <Text style={{ fontFamily: 'Inter-Regular', fontSize: 34, fontWeight: 600, letterSpacing: -0.8, color: colors.fg, lineHeight: 44, numberOfLines: 2, ellipsizeMode: 'tail' }}>{ready ? post.title : item.title}</Text>
            <Text style={{ fontFamily: 'Inter-Regular', fontSize: 20, color: colors.muted, lineHeight: 28, numberOfLines: 2, ellipsizeMode: 'tail' }}>{meta}</Text>
            <ScrollView style={{ flex: 1, marginTop: 6 }}>
              <View style={{ gap: 16, paddingBottom: 12, paddingRight: 12 }}>
                {status === 'loading' ? (
                  <View style={{ height: 420, alignItems: 'center', justifyContent: 'center', gap: 24 }}>
                    <Spinner />
                    <Text style={{ fontFamily: 'Inter-Regular', fontSize: 22, color: colors.muted, lineHeight: 30 }}>{t('web.reading')}</Text>
                  </View>
                ) : null}
                {status === 'failed' ? (
                  <Text style={{ fontFamily: 'Inter-Regular', fontSize: 22, color: '#ffc9c9', lineHeight: 32 }}>{`${t('web.readingFailed')} ${error ? `(${error})` : ''}`}</Text>
                ) : null}
                {ready && post.desc ? <Text style={{ fontFamily: 'Inter-Regular', fontSize: 21, color: '#d5dff8', lineHeight: 32 }}>{post.desc}</Text> : null}
                {ready && files.length === 0 ? <Text style={{ fontFamily: 'Inter-Regular', fontSize: 22, color: colors.muted, lineHeight: 32 }}>{t('web.noLinks')}</Text> : null}
                {ready ? files.map((file, fileIndex) => {
                  const heading = [file.label && file.label !== 'Game' ? file.label : '', file.note || '', file.version || ''].filter(Boolean).join('  \xB7  ');
                  return (
                    <View key={`file:${fileIndex}`} style={{ gap: 12, borderRadius: 14, borderWidth: 1, borderColor: HAIRLINE, backgroundColor: colors.canvas, paddingHorizontal: 22, paddingVertical: 18 }}>
                      {heading ? <Text style={{ fontFamily: 'Inter-Regular', fontSize: 19, fontWeight: 600, color: colors.accent, lineHeight: 27, numberOfLines: 1, ellipsizeMode: 'tail' }}>{heading}</Text> : null}
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                        {orderedHosts(file.hosts).map((host, hostIndex) => (
                          <Button2
                            key={`host:${hostIndex}`}
                            variant="secondary"
                            icon={hostIcon(host)}
                            label={hostLabel(host)}
                            focusKey={`web:dl:${fileIndex}:${hostIndex}`}
                            autoFocus={fileIndex === 0 && hostIndex === 0}
                            onPress={() => onDownload(file, host)}
                          />
                        ))}
                      </View>
                    </View>
                  );
                }) : null}
                {notice ? (
                  <View style={{ gap: 12, borderRadius: 14, borderWidth: 1, borderColor: '#ffc43d66', backgroundColor: '#1a2554', paddingHorizontal: 22, paddingVertical: 18 }}>
                    <Text style={{ fontFamily: 'Inter-Regular', fontSize: 21, fontWeight: 600, color: colors.fg, lineHeight: 30 }}>{t('web.added')}</Text>
                    <Text style={{ fontFamily: 'Inter-Regular', fontSize: 19, color: colors.muted, lineHeight: 28 }}>{t('web.addedDetail')}</Text>
                  </View>
                ) : null}
                {error && status !== 'failed' ? <Text style={{ fontFamily: 'Inter-Regular', fontSize: 21, color: '#ffc9c9', lineHeight: 30 }}>{error}</Text> : null}
              </View>
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 14, paddingTop: 6 }}>
              <Button2 variant="outline" icon="chevronLeft" label={t('hints.back')} focusKey="web:dialog:back" autoFocus={!ready} onPress={onClose} />
              {notice ? <Button2 variant="primary" icon="download" label={t('web.openDownloads')} focusKey="web:dialog:downloads" autoFocus onPress={onOpenDownloads} /> : null}
            </View>
          </View>
        </motion.View>
      </View>
    </FocusScope>
  );
}

function WebScreen({ onBack }) {
  const t = useT();
  const nav = useNavActions();
  const chosenRoot = useDownloadRoot();
  const pkgSetting = usePkgMode();
  const [siteId, setSiteId] = useState(() => (cache.site && WEB_SITES.some((site) => site.id === cache.site) ? cache.site : WEB_SITES[0].id));
  const [lists, setLists] = useState(() => ({ ...cache.lists }));
  const [dialog, setDialog] = useState(null);

  const patch = (id, changes) => {
    setLists((previous) => {
      const next = { ...previous, [id]: { items: [], status: 'loading', error: '', next: null, ...(previous[id] || {}), ...changes } };
      cache.lists = next;
      return next;
    });
  };

  const load = async (id, more) => {
    const current = cache.lists[id] || { items: [], next: null, status: 'idle' };
    if (current.status === 'loading') return;
    if (more && !current.next) return;
    const before = more ? current.items || [] : [];
    patch(id, { status: 'loading', error: '', items: before });
    try {
      const page = await fetchList(Http, id, more ? current.next : undefined);
      const latest = cache.lists[id] || { items: before };
      const base = more ? latest.items || before : [];
      const seen = new Set(base.map((item) => item.id));
      const items = base.concat((page.items || []).filter((item) => !seen.has(item.id)));
      patch(id, { items, next: page.next || null, status: 'ready', error: '' });
      console.log(`[web] ${id}: ${(page.items || []).length} games listed, next ${page.next || 'none'}`);
    } catch (error) {
      console.log(`[web] ${id} list failed: ${error.message}`);
      patch(id, { status: 'failed', error: error.message });
    }
  };

  useEffect(() => {
    if (!cache.lists[siteId]) void load(siteId, false);
  }, [siteId]);

  const choose = (id) => {
    cache.site = id;
    setSiteId(id);
  };

  const openItem = async (item) => {
    const id = siteId;
    setDialog({ siteId: id, item, status: 'loading', post: null, error: '', notice: false });
    try {
      const post = await fetchDetail(Http, id, item.url);
      console.log(`[web] ${id}: read ${post.title} (${(post.files || []).length} file row(s))`);
      setDialog((previous) => (previous && previous.item.id === item.id && previous.siteId === id ? { ...previous, status: 'ready', post, error: '' } : previous));
    } catch (error) {
      console.log(`[web] ${id}: page failed: ${error.message}`);
      setDialog((previous) => (previous && previous.item.id === item.id && previous.siteId === id ? { ...previous, status: 'failed', error: error.message } : previous));
    }
  };

  const startDownload = (file, host) => {
    try {
      const post = dialog.post;
      const roots = storageRoots();
      const root = roots.includes(chosenRoot) ? chosenRoot : roots[0];
      if (!root) throw new Error(t('downloads.addLinkNoDrive'));
      const streamMode = pkgSetting === 'app' ? 'here' : pkgSetting === 'console' ? 'console' : undefined;
      const provider = host.host === 'pspkg' ? 'PSPKG' : host.host === 'dlpsgame' ? 'DLPSGame' : `${siteOf(dialog.siteId).name} ${host.name}`;
      const extension = dialog.siteId === 'dlpsgame' ? 'bin' : 'pkg';
      const baseName = `${post.title}${file.label && file.label !== 'Game' ? ` ${file.label}` : ''}`;
      const filename = safeFileName(baseName, extension);
      // The row's other mirrors ride along as spares: the queue tries them by itself when the
      // chosen one can only be read in a browser, so any press starts the download when one mirror
      // of the row works without a check.
      const mirrors = orderedHosts(file.hosts)
        .filter((entry) => entry.url !== host.url)
        .map((entry) => ({
          url: entry.url,
          provider: entry.host === 'pspkg' ? 'PSPKG' : entry.host === 'dlpsgame' ? 'DLPSGame' : `${siteOf(dialog.siteId).name} ${entry.name}`,
        }));
      enqueueWeb(downloadQueue(), {
        url: host.url,
        filename,
        title: baseName,
        titleId: file.titleId || post.titleId || '',
        provider,
        root,
        streamMode,
        mirrors,
      });
      console.log(`[web] queued ${provider} (direct): ${host.url}`);
      setDialog((previous) => (previous ? { ...previous, notice: true, error: '' } : previous));
    } catch (error) {
      setDialog((previous) => (previous ? { ...previous, notice: false, error: error.message } : previous));
    }
  };

  const openDownloads = () => {
    setDialog(null);
    nav.push({ name: 'downloads' }, 'nav:downloads');
  };

  const back2 = () => { onBack(); return true; };
  const site = siteOf(siteId);
  const list = lists[siteId] || { items: [], status: 'loading', error: '', next: null };
  const loading = list.status === 'loading';
  const items = list.items || [];

  return (
    <FocusScope autoFocus onBack={back2}>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 48, paddingTop: 34 }}>
          <Logo compact size={46} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontFamily: 'Inter-Regular', fontSize: 34, fontWeight: 600, letterSpacing: -0.8, color: colors.fg, lineHeight: 44 }}>{t('web.title')}</Text>
            <Text style={{ fontFamily: 'Inter-Regular', fontSize: 20, color: colors.muted, lineHeight: 28, numberOfLines: 1, ellipsizeMode: 'tail' }}>{t('web.subtitle')}</Text>
          </View>
          <Text style={{ fontFamily: 'Inter-Regular', fontSize: 19, color: colors.subtle, lineHeight: 26 }}>{site.list.replace(/^https?:\/\//, '').replace(/\/$/, '')}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 48, paddingTop: 20 }}>
          {WEB_SITES.map((entry) => (
            <Tab key={entry.id} site={entry} current={entry.id === siteId} count={(lists[entry.id] || {}).items ? (lists[entry.id].items || []).length : 0} autoFocus={entry.id === siteId} onPress={() => choose(entry.id)} />
          ))}
          {loading && items.length > 0 ? <Spinner size={30} /> : null}
        </View>
        {!items.length && loading ? <Status busy text={t('web.loading')} /> : null}
        {!items.length && !loading && list.status === 'failed' ? (
          <Status error={list.error ? `${t('web.failed')} (${list.error})` : t('web.failed')} retryLabel={t('web.retry')} onRetry={() => void load(siteId, false)} retryKey="web:retry" />
        ) : null}
        {items.length > 0 ? (
          <ScrollView style={{ flex: 1, paddingHorizontal: 48, paddingTop: 26 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 22, rowGap: 28, paddingBottom: 40 }}>
              {items.map((item) => (
                <Tile key={item.id} item={item} siteId={siteId} onOpen={openItem} />
              ))}
            </View>
            <View style={{ alignItems: 'center', paddingBottom: 110, paddingTop: 8 }}>
              {list.status === 'failed' ? (
                <Text style={{ fontFamily: 'Inter-Regular', fontSize: 21, color: '#ffc9c9', lineHeight: 30, marginBottom: 14 }}>{t('web.failed')}</Text>
              ) : null}
              {list.next && !loading ? <Button2 variant="secondary" icon="chevronDown" label={t('web.loadMore')} focusKey="web:more" onPress={() => void load(siteId, true)} /> : null}
              {list.next && loading ? <Spinner size={32} /> : null}
              {!list.next && !loading && list.status === 'ready' ? <Text style={{ fontFamily: 'Inter-Regular', fontSize: 20, color: colors.subtle, lineHeight: 28 }}>{t('web.end')}</Text> : null}
            </View>
          </ScrollView>
        ) : null}
        {dialog ? <WebDialog state={dialog} onClose={() => setDialog(null)} onDownload={startDownload} onOpenDownloads={openDownloads} /> : null}
      </View>
    </FocusScope>
  );
}

export { WebScreen };
