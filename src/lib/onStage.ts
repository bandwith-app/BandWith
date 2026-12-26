import React from 'react';

/** Live is on the screen. Its sheets open on <body>, outside its black, so they ask here which look to take. */
let stages = 0;
const listeners = new Set<() => void>();
const move = (by: number) => {
  stages += by;
  listeners.forEach((l) => l());
};
const listen = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Live is on the screen now. What it means for notifications: quietNow() in lib/liveMode.ts. */
export const onStageNow = (): boolean => stages > 0;
/** Told when Live opens and closes. */
export const onStageChange = listen;

/** Stage mode, while it is mounted. */
export const useBeOnStage = () =>
  React.useLayoutEffect(() => {
    move(1);
    return () => move(-1);
  }, []);

/** The look of a sheet that opens both from the song's page and from Live: black on stage, else the theme's. */
export const useSheetTone = (): 'dark' | 'light' =>
  React.useSyncExternalStore(
    listen,
    () => (stages > 0 ? 'dark' : 'light'),
    () => 'light',
  );
