// Interface sounds, PS4 style: a short soft tick on every focus move, a crisp click on X/confirm,
// a lower soft tok on Circle/back, a dull double blip when a press is blocked, a small whoosh on
// L1/R1, and a two-tone chime for notices (assets/sounds/*.wav, baked into the build).
// The background music is gone; the only long sound is the idle ambience (ui/Ambient.jsx).

import back from '../assets/sounds/back.wav';
import confirm from '../assets/sounds/confirm.wav';
import error from '../assets/sounds/error.wav';
import focus from '../assets/sounds/focus.wav';
import notify from '../assets/sounds/notify.wav';
import page from '../assets/sounds/page.wav';
import { Sound, useNavigationEvents } from '@ps5-react/core';

  var PAGE_PAN = { l1: -0.4, l2: -0.4, r1: 0.4, r2: 0.4 };
  function useInterfaceSounds() {
    useNavigationEvents((event) => {
      if (event.type === "move") Sound.play(focus);
      else if (event.type === "blocked") Sound.play(error);
      else if (event.type === "press") Sound.play(event.handled ? confirm : error);
      else if (event.handled && event.type === "back") Sound.play(back);
      else if (event.handled && event.action in PAGE_PAN) Sound.play(page, { pan: PAGE_PAN[event.action] });
      else if (event.handled) Sound.play(confirm);
    });
  }
  var playNotify = () => Sound.play(notify);
  var playError = () => Sound.play(error);

export { playError, playNotify, useInterfaceSounds };
