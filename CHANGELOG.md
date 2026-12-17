# Changelog

Toutes les modifications notables de CYNES Reporting sont documentées ici.

Le format s’inspire de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et le projet suit le [versionnement sémantique](https://semver.org/lang/fr/).

## [Unreleased]

### Added

- Accès examinateur Meta (Paramètres comptes) : un mot de passe séparé, généré et affiché une seule fois, à donner à l’équipe de Meta pour l’examen de l’application. Avec lui, on ne voit que les comptes Instagram de test connectés avec cet accès : ni les clients de l’agence, ni les rapports, ni l’envoi d’e-mails (les routes concernées répondent 403). Supprimer ou régénérer l’accès déconnecte les examinateurs. Le cookie de la connexion Instagram est désormais signé.
- Bouton « Se connecter avec Instagram » dans « Ajouter un compte » : connexion officielle Instagram (Instagram Business Login) avec les autorisations profil et statistiques (les commentaires viendront avec leur boîte de réception, une fois l’application validée par Meta), échange du code contre un token de 60 jours et première actualisation du compte. Nouveaux réglages `INSTAGRAM_APP_ID` et `INSTAGRAM_APP_SECRET`. Coller un token reste possible.
- Page publique « Politique de confidentialité » (`/confidentialite`), lisible sans connexion, demandée par Meta pour la validation de l’application. Les pages de l’outil passent dans un groupe de routes `(app)` (adresses inchangées). Supprimer un compte efface désormais aussi ses rapports, son historique mensuel et ses alertes.
- Mode de simulation locale pour tester le parcours d’envoi sans expédier d’e-mail.
- Copie interne invisible envoyée séparément avec un objet dédié.
- Taux d’engagement par post ((Interactions des posts publiés sur la période ÷ Nombre de ces posts ÷ Followers au total) × 100, hors stories) dans la vue d’ensemble, le PDF et les données de l’analyse IA, comparé à la période précédente en points.
- Renouvellement automatique des tokens Instagram (vérification toutes les 12 h, renouvellement dès qu’un token a 7 jours) avec une notification dans l’application.
- Page « Envoi des rapports » : préparation en un clic des rapports de tous les comptes (statistiques, analyse IA, vignettes intégrées), aperçu du PDF, modification du rapport (analyse) et de l’e-mail (destinataire, objet, message), envoi compte par compte ou groupé, renvoi d’un rapport déjà envoyé, récapitulatif unique des envois à l’adresse de copie interne (au lieu d’une copie de chaque rapport) avec suivi par compte (prêt, à vérifier, erreur, envoyé) et historique par mois.
- Préparation automatique des rapports du mois écoulé le 2 du mois à 8 h (heure de Paris), rattrapée jusqu’au 14 si le serveur était arrêté et reprise après un redémarrage, avec un e-mail « rapports prêts à relire » à l’adresse de copie interne et un bandeau sur le tableau de bord tant que des rapports restent à envoyer. Aucun rapport n’est envoyé aux clients sans validation.
- Nouvelle page « Accueil » : alertes sur tous les comptes, vérifiés automatiquement toutes les 6 h ou à la demande. Post au-dessus (≈ 2× les vues habituelles) ou en dessous (≈ −60 %) de la moyenne du compte, aucune publication depuis 10 jours, vues ou couverture des 7 derniers jours en baisse de 30 % ou plus, token expiré, bientôt expiré ou accès bloqué. Chaque alerte peut être masquée et renvoie vers le post, les statistiques du compte ou les paramètres des comptes ; carte des rapports du mois à envoyer.

### Changed

- Nouvelle interface en deux modes, choisis avec le sélecteur en haut du menu (menu latéral sur ordinateur, onglets en bas sur mobile). Vue agence (tous les comptes) : « Accueil » et « Rapports ». Vue compte (`/comptes/[id]`) : « Vue d’ensemble » (followers, vues, couverture et interactions depuis le début du mois comparées aux mêmes jours du mois précédent, dernier post, alertes et publications récentes du compte), « Statistiques » (le tableau de bord, chargé directement sur le compte) et « Rapports » (le rapport mensuel de ce seul compte). La gestion des comptes, auparavant dans une fenêtre, devient la page « Paramètres comptes » (`/parametres`), en bas du menu. Dans un compte, un lien « Retour à l’accueil » (une flèche sur mobile) ramène à la vue agence.
- Le formulaire d’envoi par e-mail laisse place à une confirmation visuelle après un envoi réussi.
- Le message par défaut mentionne le mois du rapport et intègre la signature de l’équipe CYNES.
- La mention technique du compte et des dates ISO a été retirée du corps de l’e-mail.
- Suppression de la limite de 90 jours : toute période passée peut être consultée.
- La carte « Clics sur un lien » devient « Clics sur le lien en bio » pour la distinguer de la métrique de Meta Business Suite.
- À l’ouverture, aucun compte n’est présélectionné et aucune statistique n’est chargée : l’accueil invite à sélectionner le compte à analyser.
- Grand écran : interface pleine largeur, indicateurs sur une ligne, graphiques sur trois colonnes et colonne latérale pour l’analyse et le top contenus.
- Mobile, portable et grand écran : cartes « Followers au total » (bleu nuit) et « Taux d’engagement » (teinte claire) mises en avant, à l’écran comme dans le PDF.
- PDF : définitions simplifiées pour les clients (taux d’engagement sans formule, clics sur le lien reformulés, explication des followers retirée).
- Mobile : actions sur une ligne, indicateurs par trois avec libellés courts, graphiques en accordéon compact et top contenus resserré.

### Fixed

- Mise à niveau de sécurité de Next.js 16.4.0 vers 16.4.5.
- Une session expirée ramène à l’écran de connexion au lieu d’afficher « Non autorisé. ».
- Grand écran : les graphiques ne débordent plus de leur carte et s’alignent avec le bas du top contenus.
- L’historique mensuel restait figé sur les données d’un mois mis en cache avant sa fin ; juillet n’est plus estimé mais récupéré auprès de Meta.

## [0.2.0] - 2026-11-04

### Added

- Gestion de plusieurs comptes Instagram avec tokens chiffrés dans SQLite.
- Adresse e-mail client associée à chaque compte Instagram.
- Envoi du rapport PDF par e-mail via SMTP.
- Analyse éditoriale du rapport générée avec l’API OpenAI.
- Aperçu PDF intégré au dashboard avec mémorisation du dernier rapport.
- Historique mensuel des performances et Top 3 des contenus.
- Déploiement Docker automatisé sur le VPS avec GitHub Actions.

### Changed

- Rapport PDF réparti sur deux pages avec pagination explicite.
- Vue d’ensemble rééquilibrée avec des KPI plus lisibles.
- Définitions des indicateurs regroupées sous forme de liste à puces.
- Deux premiers graphiques conservés sur la première page.
- Quatre graphiques restants et Top contenus regroupés sur la deuxième page.

### Fixed

- Isolation des services Docker de CYNES Reporting et My Wallet Finance.
- Installation de Playwright et Chromium dans l’image de production.
- Fermeture des explications au clic extérieur.
- Affichage invalide du nombre total de followers.

## [0.1.0] - 2026-11-03

### Added

- Première version du dashboard CYNES Reporting.
- Récupération des statistiques réelles via l’API Instagram officielle.
- KPI, graphiques Recharts et génération du rapport PDF avec Playwright.

[Unreleased]: https://github.com/cyril-philippart/reporting-insta/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/cyril-philippart/reporting-insta/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/cyril-philippart/reporting-insta/releases/tag/v0.1.0
