/**
 * Legacy export kept so any lingering imports still typecheck.
 * The sticky Done bar was removed — iOS uses the system keyboard toolbar,
 * and ScrollViews dismiss via swipe (`interactive` / `on-drag`).
 */
export const KEYBOARD_DONE_ACCESSORY_ID: string | undefined = undefined;

/** @deprecated No accessory bar is mounted anymore. */
export const KEYBOARD_DONE_BAR_HEIGHT = 0;

/** @deprecated No-op. Prefer swipe-to-dismiss on ScrollView. */
export function KeyboardDoneAccessory() {
  return null;
}
