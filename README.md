# CYNES Reporting

Dashboard interne de reporting Instagram affichant simultanément les vues, la couverture, les interactions, les nouveaux followers, les visites et les clics sur un lien.

L’historique des versions est disponible dans le [changelog](./CHANGELOG.md).

Le rapport inclut également les trois publications, carrousels ou Reels publiés dans la période qui totalisent actuellement le plus de vues.

## Configuration

1. Copier `.env.example` vers `.env.local`.
2. Renseigner `CYNES_ADMIN_PASSWORD` avec le mot de passe de l’administration.
3. Générer `CYNES_ENCRYPTION_KEY` avec une valeur aléatoire d’au moins 32 caractères. Ne plus modifier cette clé après l’ajout des comptes.
4. Installer Chromium pour la génération PDF : `npx playwright install chromium`.

Les comptes Instagram se gèrent ensuite depuis **Gérer les comptes** dans l’en-tête. Le serveur vérifie chaque token auprès de Meta, puis l’enregistre chiffré dans SQLite. `INSTAGRAM_ACCESS_TOKEN` reste uniquement un secours de migration et peut être retiré une fois le compte ajouté depuis l’interface.

Les tokens longue durée expirent 60 jours après leur émission. Le serveur vérifie les comptes au démarrage puis toutes les 12 h, et renouvelle tout token âgé d’au moins 7 jours via `refresh_access_token` (`src/lib/instagram/token-refresh.ts`). Une notification apparaît dans l’application après chaque renouvellement. Un token déjà expiré ne peut plus être renouvelé : il faut le régénérer dans l’app Meta.

### Envoi des rapports

La page `/envois` prépare les rapports du dernier mois complet pour tous les comptes actifs : statistiques Meta, analyse IA et vignettes des top contenus intégrées au rapport (les URL d’images Meta expirent). Les comptes sont traités un par un en tâche de fond. Chaque rapport peut être relu, modifié (destinataire, analyse) ou actualisé, puis les rapports cochés sont envoyés en une fois. Les rapports et l’état des envois sont stockés dans la table `campaign_reports` (`src/lib/campaigns/`) ; un rapport déjà envoyé peut être corrigé puis renvoyé explicitement. Après chaque envoi, un récapitulatif unique part à `REPORT_EMAIL_BCC`.

Le 2 du mois à 8 h (heure de Paris), le serveur prépare seul les rapports du mois écoulé (`src/lib/campaigns/schedule.ts` : vérification toutes les 30 min, rattrapage jusqu’au 14, reprise après redémarrage, table `campaign_runs`), puis envoie à `REPORT_EMAIL_BCC` un e-mail « rapports prêts à relire » avec un lien vers `APP_URL/envois`. Rien n’est envoyé aux clients sans validation. Si les rapports du mois ont déjà été préparés à la main, aucune préparation ni notification n’a lieu.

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
