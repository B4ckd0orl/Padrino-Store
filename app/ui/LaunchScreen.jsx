// The loading screen between launch and the store: the EL NIÑO winter scene (assets/loading-bg.png,
// the round badge and wordmark top-left) with an animated loading bar over the bottom of the photo.
// It runs by itself for a couple of seconds and hands over to the store; any button skips it.

import '../assets/Inter-Regular.ttf';
import { useEffect, useRef, useState } from 'react';
import loadingArt from '../assets/loading-bg.png';
import { useT } from '../i18n/index.js';
import { ProgressBar } from './ProgressBar.jsx';
import { colors } from './colors.js';
import { FocusScope, Image, Text, View } from '@ps5-react/core';

var TOTAL_MS = 2600;
var TICK_MS = 60;

function LaunchScreen({ onDone }) {
  const t = useT();
  const [progress, setProgress] = useState(0.04);
  const done = useRef(false);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    onDone();
  };
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => {
      const t2 = Math.min(1, (Date.now() - started) / TOTAL_MS);
      // Ease out: the bar runs quickly at first and settles as it fills.
      setProgress(0.04 + 0.96 * (1 - Math.pow(1 - t2, 2.2)));
      if (t2 >= 1) {
        clearInterval(timer);
        finish();
      }
    }, TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return (
    <FocusScope trap autoFocus onBack={() => { finish(); return true; }} onAction={() => { finish(); return true; }}>
      <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 60, direction: 'ltr', backgroundColor: colors.canvas }}>
        <Image source={loadingArt} resizeMode="cover" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
        <View style={{ position: 'absolute', left: 64, bottom: 84, width: 1000, gap: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: 900 }}>
            <Text style={{ fontFamily: 'Inter-Regular', fontSize: 24, fontWeight: 600, letterSpacing: 6, color: colors.fg, lineHeight: 32 }}>{t('launch.loading')}</Text>
            <Text style={{ fontFamily: 'Inter-Regular', fontSize: 22, color: colors.muted, lineHeight: 30 }}>{`${Math.round(progress * 100)}%`}</Text>
          </View>
          <ProgressBar fraction={progress} width={900} active />
          <Text style={{ fontFamily: 'Inter-Regular', fontSize: 21, letterSpacing: 4, color: colors.accent, lineHeight: 30 }}>THE WORLD IS YOURS</Text>
        </View>
      </View>
    </FocusScope>
  );
}

export { LaunchScreen };
