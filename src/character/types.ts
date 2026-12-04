export type PoseId = "idle" | "wave" | "think" | "stride" | "grab" | "point" | "sit" | "dance" | "stretch";
export type ExpressionId = "calm" | "grin" | "stern" | "laugh" | "angry" | "curious" | "confused" | "surprised" | "sleepy" | "shy" | "sad" | "smug" | "focused";
export type InkId = "charcoal" | "indigo" | "sepia" | "vine";

export type StageSettings = {
  pose: PoseId;
  expression: ExpressionId;
  ink: InkId;
};

export const POSES: { id: PoseId; label: string; key: string }[] = [
  { id: "idle", label: "Idle", key: "1" },
  { id: "wave", label: "Wave", key: "2" },
  { id: "think", label: "Think", key: "3" },
  { id: "stride", label: "Walk", key: "4" },
  { id: "grab", label: "Grab", key: "5" },
  { id: "point", label: "Point", key: "6" },
  { id: "sit", label: "Sit", key: "7" },
  { id: "dance", label: "Dance", key: "8" },
  { id: "stretch", label: "Stretch", key: "9" },
];

export const EXPRESSIONS: { id: ExpressionId; label: string }[] = [
  { id: "calm", label: "Calm" },
  { id: "grin", label: "Grin" },
  { id: "stern", label: "Stern" },
  { id: "laugh", label: "Laugh" },
  { id: "angry", label: "Angry" },
  { id: "curious", label: "Curious" },
  { id: "confused", label: "Confused" },
  { id: "surprised", label: "Surprised" },
  { id: "sleepy", label: "Sleepy" },
  { id: "shy", label: "Shy" },
  { id: "sad", label: "Sad" },
  { id: "smug", label: "Smug" },
  { id: "focused", label: "Focused" },
];

export const INKS: { id: InkId; label: string; swatch: string }[] = [
  { id: "charcoal", label: "Charcoal", swatch: "bg-ink-charcoal" },
  { id: "indigo", label: "Indigo", swatch: "bg-ink-indigo" },
  { id: "sepia", label: "Sepia", swatch: "bg-ink-sepia" },
  { id: "vine", label: "Vine", swatch: "bg-ink-vine" },
];
