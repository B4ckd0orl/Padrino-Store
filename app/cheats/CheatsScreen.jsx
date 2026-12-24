// The "Mods & cheats" screen: the PS5 cheat files the community repositories publish for every
// store game that has them, and for the games already installed on this console (state/cheats.js
// holds the matching and the install). Picking a game opens its cheat files: the versions on
// offer, the cheat names each file carries (read from the repository), and a button that copies
// the file to /data/etaHEN/cheats/json/ where etaHEN reads it.
//
// Layout follows the blue-galaxy theme of the Game sources screen (web/WebScreen.jsx): the round
// logo and title on top, two tabs, full-width rows, then the title's own page.

import '../assets/Inter-Regular.ttf';
import { useEffect, useState } from 'react';
import { FocusScope, Http, ScrollView, Text, View, useIsFocused } from '@ps5-react/core';
import { games } from '../data/catalog.js';
import { CHEAT_FILES } from '../data/cheats-snapshot.js';
import { isHidden } from '../state/catalog.js';
import {
  consoleInstalledIds,
  fetchCheatFile,
  gamesWithCheats,
  installCheats,
  installedCheatFiles,
  installedWithCheats,
  useInstallState,
} from '../state/cheats.js';
import { refreshInstalled } from '../state/installed.js';
import { useNavActions } from '../state/nav.jsx';
import { useT } from '../i18n/index.js';
import { Button2 } from '../ui/Button.jsx';
import { FocusRing } from '../ui/FocusRing.jsx';
import { Icon } from '../ui/Icon.jsx';
import { Logo } from '../ui/Logo.jsx';
import { Spinner } from '../ui/Spinner.jsx';
import { colors } from '../ui/colors.js';
import { HAIRLINE } from '../ui/tokens.js';

function Tab({ id, label, count, current, autoFocus, nextFocusDown, onPress }) {
  const focused = useIsFocused();
  return (
    <View focusKey={`cheats:tab:${id}`} autoFocus={autoFocus} nextFocusDown={nextFocusDown} onPress={onPress} style={() => ({
      position: 'relative', height: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 26, borderRadius: 28,
      backgroundColor: current ? colors.accent : focused ? colors.surface2 : colors.surface,
      borderWidth: 1, borderColor: current ? colors.accent : HAIRLINE,
    })}>
      <FocusRing round="full" />
      <Text style={{ fontFamily: 'Inter-Regular', fontSize: 21, fontWeight: 600, lineHeight: 28, color: current ? colors.accentFg : focused ? colors.fg : colors.muted }}>{label}</Text>
      {count > 0 ? <Text style={{ fontFamily: 'Inter-Regular', fontSize: 19, lineHeight: 26, color: current ? '#1a1408b3' : colors.subtle }}>{String(count)}</Text> : null}
    </View>
  );
}

function Row({ row, onOpen }) {
  const t = useT();
  const focused = useIsFocused();
  return (
    <View focusKey={`cheats:row:${row.titleId}`} onPress={onOpen} style={() => ({
      position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 18, minHeight: 78,
      paddingHorizontal: 24, paddingVertical: 14, borderRadius: 12, borderWidth: 1,
      borderColor: focused ? '#ffc43d99' : HAIRLINE, backgroundColor: focused ? colors.surface2 : colors.surface,
    })}>
      <FocusRing round="md" />
      <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="package" size={20} color={colors.accent} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontFamily: 'Inter-Regular', fontSize: 22, fontWeight: 600, color: colors.fg, lineHeight: 30, numberOfLines: 1, ellipsizeMode: 'tail' }}>{row.title || row.name}</Text>
        <Text style={{ fontFamily: 'Inter-Regular', fontSize: 18, color: colors.subtle, lineHeight: 25, numberOfLines: 1, ellipsizeMode: 'tail' }}>{`${row.titleId}  \xB7  ${t('cheats.versions', { count: row.count })}`}</Text>
      </View>
      <Text style={{ fontFamily: 'Inter-Regular', fontSize: 18, fontWeight: 600, color: colors.accent, lineHeight: 26 }}>{t('cheats.files', { count: row.count })}</Text>
      <Icon name="chevronRight" size={16} color={focused ? colors.fg : colors.muted} />
    </View>
  );
}

function VersionChip({ entry, current, onPress }) {
  const focused = useIsFocused();
  return (
    <View focusKey={`cheats:ver:${entry.file}`} onPress={onPress} style={() => ({
      position: 'relative', height: 46, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, borderRadius: 23,
      backgroundColor: current ? colors.accent : focused ? colors.surface2 : colors.surface,
      borderWidth: 1, borderColor: current ? colors.accent : HAIRLINE,
    })}>
      <FocusRing round="full" />
      <Text style={{ fontFamily: 'Inter-Regular', fontSize: 19, fontWeight: 600, lineHeight: 26, color: current ? colors.accentFg : focused ? colors.fg : colors.muted }}>{entry.version || entry.file}</Text>
      <Text style={{ fontFamily: 'Inter-Regular', fontSize: 16, lineHeight: 22, color: current ? '#1a1408b3' : colors.subtle }}>{entry.source === 'etahen' ? 'etaHEN' : 'RDX'}</Text>
    </View>
  );
}

// One title's page: its cheat files as versions, the selected file's cheat names read from the
// repository (with a retry when the network fails), and the install button for that file.
function CheatDetail({ row, onClose, onOpenGame }) {
  const t = useT();
  const [index, setIndex] = useState(0);
  const entry = row.files[Math.min(index, row.files.length - 1)];
  const [fetchState, setFetchState] = useState({ status: 'loading', error: '', file: null });
  const [attempt, setAttempt] = useState(0);
  const [installed, setInstalled] = useState(() => installedCheatFiles(row.titleId));
  const [failure, setFailure] = useState('');
  const install = useInstallState(row.titleId);
  const mine = install && install.titleId === row.titleId ? install : null;
  const installing = mine && mine.state === 'installing';
  const installAt = mine ? mine.at : 0;
  useEffect(() => {
    let live = true;
    setFetchState({ status: 'loading', error: '', file: null });
    fetchCheatFile(Http, entry).then((file) => {
      if (live) setFetchState({ status: 'ready', error: '', file });
    }, (error) => {
      if (live) setFetchState({ status: 'failed', error: String((error && error.message) || error), file: null });
    });
    return () => {
      live = false;
    };
  }, [entry.file, attempt]);
  useEffect(() => {
    if (!installAt) return;
    setInstalled(installedCheatFiles(row.titleId));
  }, [installAt]);
  const runInstall = () => {
    setFailure('');
    installCheats(row.titleId, { files: [entry] }).then((result) => {
      setInstalled(installedCheatFiles(row.titleId));
      if (!result.ok) setFailure(result.error || t('cheats.installFailed'));
    }).catch((error) => setFailure(String((error && error.message) || error)));
  };
  const back2 = () => {
    onClose();
    return true;
  };
  const openGame = row.game && onOpenGame ? () => onOpenGame(row.game) : null;
  const cheats = fetchState.status === 'ready' && fetchState.file ? fetchState.file.cheats : [];
  const file = fetchState.file;
  const already = entry && installed.indexOf(entry.file) >= 0;
  const status = failure ? failure
    : installing ? t('cheats.installing')
      : mine && mine.state === 'done' ? t('cheats.installedStatus', { count: mine.cheatCount })
        : mine && mine.state === 'partial' ? t('cheats.partialStatus', { count: mine.cheatCount, failed: mine.failed.length })
          : mine && mine.state === 'failed' ? t('cheats.installFailed')
            : t('cheats.sourceNote');
  return (
    <FocusScope trap autoFocus focusKey={`cheats:detail:${row.titleId}`} onBack={back2} onAction={() => true}>
      <View style={{ flex: 1, paddingHorizontal: 48, paddingTop: 22, paddingBottom: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 20 }}>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={{ fontFamily: 'Inter-Regular', fontSize: 34, fontWeight: 600, letterSpacing: -0.8, color: colors.fg, lineHeight: 44, numberOfLines: 1, ellipsizeMode: 'tail' }}>{row.title || row.name}</Text>
            <Text style={{ fontFamily: 'Inter-Regular', fontSize: 20, color: colors.muted, lineHeight: 28 }}>{`${row.titleId}  \xB7  ${t('cheats.versions', { count: row.files.length })}${file ? `  \xB7  ${t('cheats.cheatCount', { count: file.cheats.length })}` : ''}`}</Text>
          </View>
          {installed.length > 0 ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: '#7ef0c024', borderWidth: 1, borderColor: '#7ef0c066' }}>
              <Icon name="check" size={16} color={colors.ok} />
              <Text style={{ fontFamily: 'Inter-Regular', fontSize: 19, fontWeight: 600, color: colors.ok, lineHeight: 26 }}>{t('cheats.installedBadge')}</Text>
            </View>
          ) : null}
        </View>
        {row.files.length > 1 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingTop: 16 }}>
            {row.files.map((item, i) => (
              <VersionChip key={item.file} entry={item} current={item.file === entry.file} onPress={() => {
                setIndex(i);
                setFailure('');
              }} />
            ))}
          </View>
        ) : null}
        <View style={{ flex: 1, marginTop: 16, borderRadius: 14, borderWidth: 1, borderColor: HAIRLINE, backgroundColor: colors.surface, paddingHorizontal: 24, paddingVertical: 16 }}>
          {fetchState.status === 'loading' ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
              <Spinner />
              <Text style={{ fontFamily: 'Inter-Regular', fontSize: 21, color: colors.muted, lineHeight: 30 }}>{t('cheats.reading')}</Text>
            </View>
          ) : null}
          {fetchState.status === 'failed' ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18 }}>
              <Icon name="alert" size={28} color={colors.subtle} />
              <Text style={{ width: 940, textAlign: 'center', fontFamily: 'Inter-Regular', fontSize: 21, color: '#ffc9c9', lineHeight: 30, numberOfLines: 3, ellipsizeMode: 'tail' }}>{`${t('cheats.readFailed')} (${fetchState.error})`}</Text>
              <Button2 variant="secondary" icon="restart" label={t('cheats.retry')} focusKey="cheats:retry" onPress={() => setAttempt((n) => n + 1)} />
            </View>
          ) : null}
          {fetchState.status === 'ready' ? (
            <ScrollView style={{ flex: 1 }}>
              <View style={{ gap: 10, paddingBottom: 8, paddingRight: 10 }}>
                {cheats.length === 0 ? <Text style={{ fontFamily: 'Inter-Regular', fontSize: 21, color: colors.muted, lineHeight: 30 }}>{t('cheats.noCheats')}</Text> : null}
                {cheats.map((cheat, i) => (
                  <View key={`cheat:${i}`} style={{ gap: 3, borderRadius: 10, backgroundColor: colors.canvas, borderWidth: 1, borderColor: HAIRLINE, paddingHorizontal: 18, paddingVertical: 12 }}>
                    <Text style={{ fontFamily: 'Inter-Regular', fontSize: 21, fontWeight: 600, color: colors.fg, lineHeight: 29 }}>{cheat.name}</Text>
                    {cheat.hint ? <Text style={{ fontFamily: 'Inter-Regular', fontSize: 18, color: colors.muted, lineHeight: 25 }}>{cheat.hint}</Text> : null}
                  </View>
                ))}
                {file && file.credits.length > 0 ? <Text style={{ paddingTop: 6, fontFamily: 'Inter-Regular', fontSize: 17, color: colors.subtle, lineHeight: 24 }}>{`${t('cheats.credits')}: ${file.credits.join(', ')}`}</Text> : null}
              </View>
            </ScrollView>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingTop: 14 }}>
          <Button2 variant="primary" icon="download" label={already ? t('cheats.reinstall') : t('cheats.install')} focusKey="cheats:install" autoFocus onPress={runInstall} />
          {openGame ? <Button2 variant="secondary" icon="package" label={t('cheats.openGame')} focusKey="cheats:game" onPress={openGame} /> : null}
          <View style={{ flex: 1 }} />
          <Text style={{ width: 560, textAlign: 'right', fontFamily: 'Inter-Regular', fontSize: 18, lineHeight: 26, numberOfLines: 2, ellipsizeMode: 'tail', color: failure || (mine && mine.state === 'failed') ? '#ffc9c9' : installing || (mine && mine.state === 'done') ? colors.accent : colors.muted }}>{status}</Text>
          <Button2 variant="outline" icon="chevronLeft" label={t('hints.back')} focusKey="cheats:back" onPress={onClose} />
        </View>
      </View>
    </FocusScope>
  );
}

function CheatsScreen({ onBack, onOpenGame }) {
  const t = useT();
  const { focusLater } = useNavActions();
  const [tab, setTab] = useState('store');
  const [selected, setSelected] = useState(null);
  const [, setTick] = useState(0);
  // Refresh the installed list when the screen opens, so the Installed tab counts real titles.
  useEffect(() => {
    refreshInstalled();
    setTick((n) => n + 1);
  }, []);
  const storeRows = gamesWithCheats(games, CHEAT_FILES, { hidden: isHidden });
  const installedRows = installedWithCheats(consoleInstalledIds(), CHEAT_FILES);
  const rows = tab === 'installed' ? installedRows : storeRows;
  const chooseTab = (id) => {
    if (id === 'installed') refreshInstalled();
    setTab(id);
  };
  const firstRow = rows.length ? `cheats:row:${rows[0].titleId}` : undefined;
  const back2 = () => {
    onBack();
    return true;
  };
  return (
    <FocusScope autoFocus onBack={back2}>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 48, paddingTop: 34 }}>
          <Logo compact size={46} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontFamily: 'Inter-Regular', fontSize: 34, fontWeight: 600, letterSpacing: -0.8, color: colors.fg, lineHeight: 44 }}>{t('cheats.title')}</Text>
            <Text style={{ fontFamily: 'Inter-Regular', fontSize: 20, color: colors.muted, lineHeight: 28, numberOfLines: 1, ellipsizeMode: 'tail' }}>{t('cheats.subtitle')}</Text>
          </View>
          <Text style={{ fontFamily: 'Inter-Regular', fontSize: 19, color: colors.subtle, lineHeight: 26 }}>{t('cheats.indexCount', { count: storeRows.length })}</Text>
        </View>
        {selected ? (
          <CheatDetail
            row={selected}
            onOpenGame={onOpenGame}
            onClose={() => {
              const id = selected.titleId;
              setSelected(null);
              focusLater(`cheats:row:${id}`);
            }}
          />
        ) : (
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 48, paddingTop: 20 }}>
              <Tab id="store" label={t('cheats.tab.store')} count={storeRows.length} current={tab === 'store'} autoFocus={tab === 'store'} nextFocusDown={tab === 'store' ? firstRow : undefined} onPress={() => chooseTab('store')} />
              <Tab id="installed" label={t('cheats.tab.installed')} count={installedRows.length} current={tab === 'installed'} autoFocus={tab === 'installed'} nextFocusDown={tab === 'installed' ? firstRow : undefined} onPress={() => chooseTab('installed')} />
            </View>
            {rows.length === 0 ? (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, paddingBottom: 120 }}>
                <Icon name="package" size={32} color={colors.subtle} />
                <Text style={{ fontFamily: 'Inter-Regular', fontSize: 27, fontWeight: 600, color: colors.fg, lineHeight: 38 }}>{tab === 'installed' ? t('cheats.emptyInstalled') : t('cheats.emptyStore')}</Text>
                <Text style={{ width: 820, textAlign: 'center', fontFamily: 'Inter-Regular', fontSize: 21, color: colors.muted, lineHeight: 32, numberOfLines: 3, ellipsizeMode: 'tail' }}>{tab === 'installed' ? t('cheats.emptyInstalledDetail') : t('cheats.emptyStoreDetail')}</Text>
                {tab === 'installed' ? (
                  <Button2 variant="secondary" icon="restart" label={t('cheats.refresh')} focusKey="cheats:refresh" autoFocus onPress={() => {
                    refreshInstalled();
                    setTick((n) => n + 1);
                  }} />
                ) : null}
              </View>
            ) : (
              <ScrollView style={{ flex: 1, paddingHorizontal: 48, paddingTop: 22 }}>
                <View style={{ gap: 12, paddingBottom: 40 }}>
                  {rows.map((row) => (
                    <Row key={row.titleId} row={row} onOpen={() => setSelected(row)} />
                  ))}
                </View>
              </ScrollView>
            )}
          </View>
        )}
      </View>
    </FocusScope>
  );
}

export { CheatsScreen };
