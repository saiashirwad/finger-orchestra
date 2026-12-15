import type { Point } from "./gesture.ts";

type Detection = {
  landmarks: Point[][];
  handedness: { categoryName: string; score: number }[][];
};

// Only the preview is mirrored. The detector sees the original camera frame,
// so Left means the player's anatomical left, regardless of screen position.
export function leftHandTracker() {
  let previous: Point | undefined;
  let lastSeen = -Infinity;
  let streak = 0;
  return ({ landmarks, handedness }: Detection, now: number): Point[] => {
    const matches = landmarks.filter((hand, i) => {
      const label = handedness[i]?.[0];
      return hand.length === 21 && label?.categoryName === "Left" && label.score >= 0.8;
    });
    // Don't guess when both hands are labeled left. Keep the gesture
    // controller's existing short grace period for transient occlusions.
    if (
      matches.length !== 1 ||
      handedness.filter(([label]) => label?.categoryName === "Left").length !== 1
    ) {
      streak = 0;
      return [];
    }
    const hand = matches[0];
    const palm = hand[9];
    const elapsed = now - lastSeen;
    if (
      previous &&
      elapsed < 200 &&
      Math.hypot(palm.x - previous.x, palm.y - previous.y) > 0.13 + 0.003 * elapsed
    ) {
      streak = 0;
      return [];
    }
    if (elapsed >= 200) streak = 0;
    previous = palm;
    lastSeen = now;
    // A single misclassified frame must never acquire control.
    streak = Math.min(streak + 1, 3);
    return streak === 3 ? hand : [];
  };
}
