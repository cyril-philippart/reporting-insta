export const METRIC_ORDER = ["views", "reach", "total_interactions", "follows", "profile_views", "website_clicks"] as const;
export type InstagramMetric = (typeof METRIC_ORDER)[number];

export const METRICS: Record<InstagramMetric, { label: string; shortLabel: string; dailyLabel: string; description: string }> = {
  views: { label: "Vues", shortLabel: "Vues", dailyLabel: "Vues quotidiennes", description: "Le nombre de fois où votre contenu Instagram a été affiché ou lu. Une même personne peut générer plusieurs vues." },
  reach: { label: "Couverture", shortLabel: "Couverture", dailyLabel: "Couverture quotidienne", description: "Le nombre estimé de comptes uniques qui ont vu votre contenu Instagram au moins une fois." },
  total_interactions: { label: "Nombre d’interactions", shortLabel: "Interactions", dailyLabel: "Interactions quotidiennes", description: "Le nombre total d’actions effectuées sur votre contenu, notamment les mentions J’aime, commentaires, enregistrements et partages." },
  follows: { label: "Followers en plus", shortLabel: "Followers en +", dailyLabel: "Nouveaux followers quotidiens", description: "Le nombre de comptes qui ont commencé à suivre votre compte Instagram pendant la période. Les désabonnements ne sont pas déduits." },
  profile_views: { label: "Visites", shortLabel: "Visites", dailyLabel: "Visites quotidiennes", description: "Le nombre de fois où votre profil Instagram a été consulté pendant la période sélectionnée." },
  website_clicks: { label: "Clics sur le lien en bio", shortLabel: "Clics sur lien", dailyLabel: "Clics quotidiens", description: "Le nombre de fois où des personnes ont appuyé sur le lien de site web présent dans la bio de votre profil Instagram. Cette métrique diffère de « Clics sur un lien » dans Meta Business Suite, qui compte d’autres liens (stories, contenus)." },
};

export type DailyView = {
  date: string;
  value: number | null;
};

export type MetricData = {
  metric: InstagramMetric;
  total: number | null;
  previousTotal: number | null;
  evolution: number | null;
  daily: DailyView[];
  consistency: {
    status: "consistent" | "mismatch" | "unavailable";
    dailySum: number | null;
  };
};

export type ReportData = {
  /**
   * followersCount is the count on followersDate: the end of the period, worked out from the
   * current count, or today when that could not be done. followersDate is absent from older reports.
   */
  account: { id: string; username: string; followersCount: number | null; followersDate?: string };
  period: { start: string; end: string };
  previousPeriod: { start: string; end: string };
  metrics: Record<InstagramMetric, MetricData>;
  history: Record<InstagramMetric, MonthlyMetric[]>;
  topContent: TopContent[];
  /**
   * Posts published (stories excluded) during the period and the previous one, with the sum of
   * their lifetime interactions. Absent from reports saved before it existed.
   */
  postStats?: Record<"current" | "previous", { posts: number; interactions: number }>;
};

export type MonthlyMetric = {
  month: string;
  value: number | null;
  status: "meta" | "estimated" | "partial";
  coveredDays: number;
  totalDays: number;
};

export type TopContent = {
  id: string;
  caption: string | null;
  type: "Publication" | "Carrousel" | "Reel";
  publishedAt: string;
  imageUrl: string | null;
  permalink: string;
  views: number | null;
  reach: number | null;
  interactions: number | null;
  /** Absent from data saved before they were collected. Meta's API has no reposts count. */
  likes?: number | null;
  comments?: number | null;
  saves?: number | null;
  shares?: number | null;
};
