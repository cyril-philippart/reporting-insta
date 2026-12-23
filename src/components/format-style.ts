import { CircleFadingPlus, Film, Images, Square, type LucideIcon } from "lucide-react";
import type { PostFormat } from "@/lib/calendar/types";

export const FORMAT_ICONS: Record<PostFormat, LucideIcon> = { Publication: Square, Carrousel: Images, Reel: Film, Story: CircleFadingPlus };

/** One color per format, everywhere in the app: blue posts, violet carousels, pink reels. */
export const FORMAT_COLORS: Record<PostFormat, { badge: string; chip: string; dot: string; top: string }> = {
  Publication: { badge: "bg-[#e3effa] text-[#1d5f9a]", chip: "border-[#2f80c9] bg-[#eaf3fb]", dot: "bg-[#2f80c9]", top: "border-t-[#2f80c9]" },
  Carrousel: { badge: "bg-[#efe8fb] text-[#5b36a8]", chip: "border-[#7b4fd1] bg-[#f3eefc]", dot: "bg-[#7b4fd1]", top: "border-t-[#7b4fd1]" },
  Reel: { badge: "bg-[#fce6ee] text-[#a8264f]", chip: "border-[#d6336c] bg-[#fdedf3]", dot: "bg-[#d6336c]", top: "border-t-[#d6336c]" },
  Story: { badge: "bg-[#fdeedd] text-[#a14a0c]", chip: "border-[#e8710a] bg-[#fef3e6]", dot: "bg-[#e8710a]", top: "border-t-[#e8710a]" },
};
