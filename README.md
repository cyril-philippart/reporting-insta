# CYNES Reporting

Dashboard interne de reporting Instagram affichant simultanément les vues, la couverture, les interactions, les nouveaux followers, les visites et les clics sur un lien.

L’historique des versions est disponible dans le [changelog](./CHANGELOG.md).

Le rapport inclut également les trois publications, carrousels ou Reels publiés dans la période qui totalisent actuellement le plus de vues.

## Configuration

1. Copier `.env.example` vers `.env.local`.
2. Renseigner `CYNES_ADMIN_PASSWORD` avec le mot de passe de l’administration.
3. Générer `CYNES_ENCRYPTION_KEY` avec une valeur aléatoire d’au moins 32 caractères. Ne plus modifier cette clé après l’ajout des comptes.
4. Installer Chromium pour la génération PDF : `npx playwright install chromium`.

Les comptes Instagram se gèrent ensuite depuis **Paramètres comptes** (`/parametres`), en bas du menu. « Ajouter un compte » passe par la connexion Instagram (Instagram Business Login) : le titulaire se connecte sur instagram.com et accepte les autorisations, puis le serveur échange le code reçu contre un token de 60 jours (`src/lib/instagram/oauth.ts`). Il faut renseigner `INSTAGRAM_APP_ID` et `INSTAGRAM_APP_SECRET` (tableau de bord Meta, connexion professionnelle Instagram) et déclarer l’URL de redirection `APP_URL` + `/api/instagram/connect/callback` dans ce même écran. Coller un token reste possible en secours. Le serveur vérifie chaque token auprès de Meta, puis l’enregistre chiffré dans SQLite. `INSTAGRAM_ACCESS_TOKEN` reste uniquement un secours de migration et peut être retiré une fois le compte ajouté depuis l’interface.

**Accès examinateur Meta.** Pour l’examen de l’application (App Review), « Accès examinateur Meta » en bas de Paramètres comptes génère un second mot de passe, affiché une seule fois (`src/lib/auth/reviewer.ts`, haché en scrypt). Il ouvre une session « reviewer » limitée aux comptes Instagram de test qu’elle a connectés elle-même : les comptes de l’agence, les rapports, les campagnes, l’envoi d’e-mails et le collage de token lui sont refusés (403, voir `src/lib/auth/access.ts`), et ses comptes ne reçoivent jamais de rapport automatique. Supprimer ou régénérer l’accès met fin aux sessions examinateur ; supprimez-le après l’examen, ainsi que les comptes marqués « Compte de test Meta ».

Les tokens longue durée expirent 60 jours après leur émission. Le serveur vérifie les comptes au démarrage puis toutes les 12 h, et renouvelle tout token âgé d’au moins 7 jours via `refresh_access_token` (`src/lib/instagram/token-refresh.ts`). Une notification apparaît dans l’application après chaque renouvellement. Un token déjà expiré ne peut plus être renouvelé : il faut le régénérer dans l’app Meta.

### Envoi des rapports

La page `/envois` prépare les rapports du dernier mois complet pour tous les comptes actifs : statistiques Meta, analyse IA et vignettes des top contenus intégrées au rapport (les URL d’images Meta expirent). Les comptes sont traités un par un en tâche de fond. Chaque rapport peut être relu, modifié (destinataire, analyse) ou actualisé, puis les rapports cochés sont envoyés en une fois. Les rapports et l’état des envois sont stockés dans la table `campaign_reports` (`src/lib/campaigns/`) ; un rapport déjà envoyé peut être corrigé puis renvoyé explicitement. Après chaque envoi, un récapitulatif unique part à `REPORT_EMAIL_BCC`.

Le 2 du mois à 8 h (heure de Paris), le serveur prépare seul les rapports du mois écoulé (`src/lib/campaigns/schedule.ts` : vérification toutes les 30 min, rattrapage jusqu’au 14, reprise après redémarrage, table `campaign_runs`), puis envoie à `REPORT_EMAIL_BCC` un e-mail « rapports prêts à relire » avec un lien vers `APP_URL/envois`. Rien n’est envoyé aux clients sans validation. Si les rapports du mois ont déjà été préparés à la main, aucune préparation ni notification n’a lieu.

La page d’**Accueil** affiche les alertes de tous les comptes. Toutes les 6 h (`src/lib/alerts/scan.ts`, vérification toutes les 30 min, première vérification une minute après le démarrage), le serveur lit pour chaque compte les 30 derniers posts avec leurs statistiques, puis les vues et la couverture des 7 derniers jours comparées aux 7 précédents. Les règles (`src/lib/alerts/rules.ts`) produisent les alertes : post au-dessus ou en dessous de la moyenne, compte inactif, visibilité en baisse, token expiré ou bloqué. Elles sont stockées dans la table `alerts` : une alerte masquée le reste, et une alerte dont la situation a disparu est close automatiquement. Seules des lectures sont faites chez Meta. Chaque vérification enregistre aussi un résumé du compte (table `account_snapshots` : followers, vues, couverture, interactions et nouveaux followers depuis le début du mois comparés aux mêmes jours du mois précédent, derniers posts), affiché dans sa **Vue d’ensemble** (`/comptes/[id]`). L’interface a deux modes : la vue agence (`/`, `/envois`) couvre tous les comptes, la vue compte (`/comptes/[id]`, `/comptes/[id]/statistiques`, `/comptes/[id]/rapports`) un seul client.

### Calendrier éditorial

Le **Calendrier** (`/calendrier` pour tous les comptes ; pour un client, menu **Publication**, `/comptes/[id]/publication`, qui accepte `?mois=2027-01` ; réservé à l’agence) planifie les posts : format (publication, carrousel, reel), visuels, légende, hashtags, date et heure, statut (brouillon, à valider, modification demandée, validé, publié), avec un aperçu fidèle à Instagram. Vues mois et semaine, glisser-déposer pour changer de jour, liste des jours sur mobile. Les règles d’Instagram (`src/lib/calendar/rules.ts` : une photo par publication, une vidéo par reel, 2 à 10 visuels par carrousel, 2 200 caractères, 30 hashtags) s’appliquent dès qu’un post n’est plus un brouillon. Les posts sont dans la table `planned_posts`, les fichiers dans `data/media` (table `planned_media`) : chaque fichier est envoyé seul, écrit sur le disque au fil de l’envoi (`POST /api/calendar/media`, type vérifié sur les premiers octets ; JPEG ou PNG jusqu’à 8 Mo, MP4 ou MOV jusqu’à 300 Mo), puis rattaché au post à l’enregistrement ; un fichier jamais rattaché est effacé au bout d’un jour. Supprimer un post ou un compte efface ses fichiers. `data/` est le volume persistant en production : les médias sont donc conservés entre deux déploiements.

Le menu **Calendrier éditorial** d’un compte (`/comptes/[id]/editorial`, à côté de **Publication**) prépare un mois de posts à partir de ce qui a marché. `src/lib/calendar/performance.ts` résume les 50 derniers posts (vues, interactions et interactions pour 100 vues par format, jour, créneau horaire, longueur de légende et nombre de hashtags, meilleurs et moins bons posts), puis `src/lib/ai/editorial-plan.ts` demande à l’IA choisie (ChatGPT : `OPENAI_API_KEY`, `OPENAI_MODEL` ; ou Claude : `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, via `src/lib/ai/provider.ts`, choix à côté du bouton Dicter) une analyse (ce qui marche, ce qui marche moins, recommandations) et des posts datés, avec format, idée, légende, hashtags et raison de chaque choix (`POST /api/calendar/plan`). Les légendes suivent une consigne de rédaction détaillée (accroche, récit concret, un seul appel à l’action, longueur selon le format, liste de clichés interdits), imitent les 5 légendes du compte qui ont fait le plus de vues (envoyées en entier). Le contexte du mois saisi (temps forts, promotions, fermetures) est pris en compte, et les jours passés ou déjà occupés sont évités. Les suggestions s’affichent sur la grille du mois, à côté des posts déjà prévus. Le dernier planning de chaque compte est conservé (table `editorial_plans`, `GET`/`PATCH /api/calendar/plan`) : on le retrouve en revenant sur la page, avec les cases cochées et les posts déjà ajoutés ; un nouveau planning le remplace, et supprimer le compte l’efface. Chaque suggestion montre 1 à 3 posts passés du compte choisis par l’IA comme exemples de visuel : seuls leurs identifiants sont gardés, l’image est redemandée à Instagram à l’affichage (`GET /api/calendar/plan/picture`, limité aux posts cités par le planning enregistré), car ses liens expirent. Dans le détail d’un post, **Illustrer les visuels** cherche une photo libre de droits sur Unsplash pour chaque visuel (slide du carrousel, plan du reel ou photo ; `POST /api/calendar/plan/illustrations`). L’IA écrit pour chaque visuel des mots-clés de recherche en anglais (ou, si elle ne répond pas, le début du texte du visuel est cherché en français), puis l’API Unsplash, gratuite, donne les photos (`UNSPLASH_ACCESS_KEY`, à créer sur unsplash.com/developers ; 50 recherches par heure en mode démo, 5 000 une fois l’application validée par Unsplash). **Autres photos** en propose de nouvelles. Comme l’exigent les règles d’Unsplash, les photos sont affichées depuis ses serveurs (seuls leurs liens sont gardés avec le planning), chaque photo retenue lui est signalée (« download tracking »), et le photographe et Unsplash sont crédités avec des liens. Le formulaire demande séparément le nombre de publications et carrousels (l’IA choisit entre les deux), de reels et de stories (au plus une par jour, possible le jour d’un post) ; le contexte du mois peut être dicté (bouton **Dicter**). Les stories sont un format à part entière : idée découpée en écrans, texte à écrire sur la story au lieu d’une légende, sans hashtags, et elles s’ajoutent à Publication comme les autres (une photo ou une vidéo). Dans le détail d’un post, l’aperçu Instagram est à gauche et les étapes (visuels, légende, inspirations) à droite. Dans le bloc **Légende**, on écrit ou on dicte (bouton **Dicter** : reconnaissance vocale du navigateur, en français, dans Chrome, Edge ou Safari) ce que la légende doit dire, puis **Écrire la légende** la fait réécrire par l’IA dans le ton du compte, avec ses hashtags (`POST /api/calendar/plan/caption`) ; elle remplace la légende du planning enregistré. Les suggestions cochées sont ajoutées comme brouillons ; l’idée et la raison vont dans « Idée et consignes », une note interne jamais publiée.

Le token est lu uniquement par `src/lib/instagram/client.ts`. Il ne doit jamais être préfixé par `NEXT_PUBLIC_`.

## Commandes

```bash
npm install
npm run dev
npm test
npm run lint
npm run build
```

Le serveur de développement est disponible sur [http://localhost:3000](http://localhost:3000).

## Architecture

- `src/components` : dashboard et graphique Recharts.
- `src/lib/instagram` : client Graph API, récupération groupée des métriques, breakdown des nouveaux followers, limitation de concurrence et normalisation.
- `src/lib/reporting` : périodes, calculs statistiques et types partagés.
- `src/lib/pdf` : document A4 généré côté serveur.
- `src/app/api/instagram/insights` : façade sécurisée vers Meta.
- `src/app/api/report/pdf` : génération du PDF avec Playwright.

Les dates de l’interface sont inclusives. Le service convertit la fin vers la borne `until` exclusive attendue par Meta. Une journée absente reste `null` et n’est jamais inventée comme valant zéro. La période demandée et sa période de comparaison doivent rester dans les 90 jours de rétention des insights utilisateur.
