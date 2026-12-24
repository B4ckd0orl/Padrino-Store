// The idle ambience: a quiet PS4-style home-screen pad (assets/sounds/ambient.wav). It plays only
// while the player leaves the UI alone: any navigation event stops it and restarts the idle timer,
// and it comes back after IDLE_MS of no input. The clip loops through the native player (<Video>,
// audio only) because that player can repeat and close a clip; Sound.play only fires short sounds
// once. If the file is missing the player fails quietly and the UI carries on without it.

import { useEffect, useRef, useState } from 'react';
import { jsx } from 'react/jsx-runtime';
import { Video, useNavigationEvents } from '@ps5-react/core';

  // Shipped as a resource (app.json "resources" holds assets/sounds) beside the baked short sounds.
  var AMBIENT_SOURCE = "/app0/assets/sounds/ambient.wav";
  var AMBIENT_VOLUME = 0.55;
  // Long enough that moving around never starts it, short enough to fill a pause on one screen.
  var IDLE_MS = 6000;

  function Ambient() {
    const [idle, setIdle] = (0, useState)(false);
    const timer = (0, useRef)(null);
    const arm = () => {
      if (timer.current != null) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        setIdle(true);
      }, IDLE_MS);
    };
    useNavigationEvents(() => {
      setIdle(false);
      arm();
    });
    (0, useEffect)(() => {
      arm();
      return () => {
        if (timer.current != null) clearTimeout(timer.current);
        timer.current = null;
      };
    }, []);
    if (!idle) return null;
    return /* @__PURE__ */ (0, jsx)(Video, {
      source: AMBIENT_SOURCE,
      repeat: true,
      volume: AMBIENT_VOLUME,
      muted: false,
      audio: true,
      style: { width: 1, height: 1, opacity: 0, position: "absolute", top: 0, left: 0 }
    });
  }

export { Ambient };
