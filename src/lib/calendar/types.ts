/** Editorial calendar types, shared by the server and the browser (no Node.js imports here). */
export const POST_FORMATS = ["Publication", "Carrousel", "Reel", "Story"] as const;
export type PostFormat = (typeof POST_FORMATS)[number];

export const POST_STATUSES = ["draft", "pending", "changes", "approved", "published"] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export type MediaKind = "image" | "video";

export type PlannedMedia = {
  id: string;
  kind: MediaKind;
  mime: string;
  name: string;
  size: number;
};

export type PlannedPost = {
  id: string;
  accountId: string;
  format: PostFormat;
  caption: string;
  hashtags: string;
  /** Internal: idea, what to shoot, why (never published). */
  notes: string;
  /** ISO date and time (UTC). */
  scheduledAt: string;
  status: PostStatus;
  media: PlannedMedia[];
  createdAt: string;
  updatedAt: string;
};
