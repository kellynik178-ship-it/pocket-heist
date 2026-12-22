/** CrazyGames ad placement. Midgame ads belong only at natural gameplay breaks. */

export type GameplayMoment =
  | "bank"
  | "bust"
  | "shop"
  | "pause"
  | "resume"
  | "mute"
  | "settings"
  | "close-shop"
  | "offer-watch"
  | "offer-skip"
  | "offer-pay"
  | "coupon-bank"
  | "slip"
  | "sneak";

const MIDGAME_BREAKS: ReadonlySet<GameplayMoment> = new Set(["bank", "bust"]);

/** Midgame ads may run after a banked haul or a bust. Never on a menu or shop open. */
export function shouldRequestMidgameAd(moment: GameplayMoment): boolean {
  return MIDGAME_BREAKS.has(moment);
}

/** Rewarded ads run only after the player chooses Watch on the optional double-haul offer. */
export function shouldRequestRewardedAd(moment: GameplayMoment): boolean {
  return moment === "offer-watch";
}
