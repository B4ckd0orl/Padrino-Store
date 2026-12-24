// The store front's hero banner: the EL NIÑO winter art with the wordmark and tagline baked in.
import heroArt from '../assets/hero.png';
import { Image, View } from '@ps5-react/core';
import { colors } from '../ui/colors.js';

function HeroBanner() {
  return (
    <View style={{ position: 'relative', height: 460, marginHorizontal: -48, borderRadius: 18, overflow: 'hidden', backgroundColor: colors.surface, borderWidth: 1, borderColor: '#9db8ff24' }}>
      <Image source={heroArt} resizeMode="cover" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
    </View>
  );
}

export { HeroBanner };
