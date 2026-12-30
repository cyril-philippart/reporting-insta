# Changelog

Toutes les modifications notables de CYNES Reporting sont documentées ici.

Le format s’inspire de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et le projet suit le [versionnement sémantique](https://semver.org/lang/fr/).

## [Unreleased]

### Added

- Boîte de réception des commentaires (menu « Commentaires » d’un compte, ouvert aussi à l’accès examinateur) : les commentaires des 20 dernières publications commentées, avec leurs réponses, lus sur Instagram à chaque visite (non stockés ; seule la date de dernière visite est gardée). Filtres Tous, Nouveaux, Sans réponse, Masqués ; répondre (au clavier ou en dictant), masquer ou réafficher, supprimer après confirmation, directement sur Instagram. La vue d’ensemble signale les nouveaux commentaires depuis la dernière visite. Demande l’autorisation `instagram_business_manage_comments` : un compte connecté sans elle affiche un message clair. Les comptes de démonstration ont des commentaires fictifs.
- Calendrier éditorial (menu « Calendrier », vue agence et vue par compte) : création de publications, carrousels et reels avec visuels (photos JPEG/PNG jusqu’à 8 Mo, vidéos MP4/MOV jusqu’à 300 Mo), légende, hashtags, date et heure ; aperçu fidèle à Instagram (fil ou plein écran pour un reel) ; statuts brouillon, à valider, modification demandée, validé, publié ; vues mois et semaine avec glisser-déposer, liste des jours sur mobile. Les règles d’Instagram sont vérifiées avant qu’un post quitte l’état de brouillon. Supprimer un compte efface aussi ses posts planifiés et leurs fichiers.
- Planning mensuel proposé par l’IA (menu « Calendrier éditorial » d’un compte ; les posts à préparer, valider et publier sont dans le menu « Publication », qui remplace « Calendrier » pour un compte) : analyse des 50 derniers posts (formats, jours, créneaux, légendes, hashtags), synthèse de ce qui marche et marche moins, puis suggestions de publications, carrousels et reels datées avec idée, légende, hashtags et raison ; présentées sur la grille du mois à côté des posts déjà prévus ; les suggestions retenues arrivent comme brouillons. Chaque suggestion s’ouvre dans une fenêtre de détail : les visuels à préparer d’abord, en grand et dans l’ordre, avec un bouton qui trouve une photo libre de droits par visuel (Unsplash, gratuit ; mots-clés écrits par l’IA, crédit du photographe affiché) ; puis 1 à 3 posts du compte en exemple (miniature, vues, lien vers Instagram), la légende présentée comme sur Instagram (avec un bouton Copier) et la raison du choix. Le dernier planning de chaque compte est conservé : en revenant sur la page, on le retrouve avec les posts déjà ajoutés. Légendes plus travaillées : consigne de rédaction précise (accroche, récit concret, appel à l’action varié, longueur selon le format, clichés interdits), modèles tirés des meilleures légendes du compte ; dans le détail d’un post, on écrit ou on dicte au micro ce que la légende doit dire, et l’IA l’écrit dans le ton du compte avec ses hashtags (ou propose seulement de nouveaux hashtags). Le planning se commande par type (publications et carrousels, reels, stories), le contexte du mois peut être dicté, et les stories deviennent un format du calendrier (texte sur la story, une photo ou une vidéo, aperçu plein écran). Le détail d’un post montre l’aperçu Instagram à côté des étapes à suivre. Couleur par format (publication bleue, carrousel violet, reel rose) et bouton « Valider » dans le détail d’un post. Champ « Idée et consignes » (note interne) dans l’éditeur de post. Retour en arrière : « Retirer du calendrier » dans le détail d’un contenu ajouté, « Annuler l’ajout » pour tous les contenus ajoutés (ils redeviennent à valider, cochés) et « Réinitialiser » pour supprimer le planning et retirer ses contenus du calendrier, après confirmation ; les posts déjà publiés restent. Tant qu’un planning n’est pas validé, la vue d’ensemble et Publication le signalent au lieu d’afficher ses idées. Pendant la génération, le formulaire est flouté sous une fenêtre qui montre l’avancement (étapes, temps écoulé). Choix du modèle ChatGPT à côté de chaque bouton Dicter (contexte du planning, légende d’un post) : gpt-6-luna, gpt-5.6-luna, gpt-5.4-mini (liste réglable par OPENAI_MODELS) ; le choix est mémorisé dans le navigateur. Claude (Anthropic), proposé un temps, est retiré : son API n’a pas d’offre gratuite. Messages clairs quand une IA refuse pour limite de débit (avec le délai donné) ou manque de crédit.

- Accès examinateur Meta (Paramètres comptes) : un mot de passe séparé, généré et affiché une seule fois, à donner à l’équipe de Meta pour l’examen de l’application. Avec lui, on ne voit que les comptes Instagram de test connectés avec cet accès : ni les clients de l’agence, ni les rapports, ni l’envoi d’e-mails (les routes concernées répondent 403). Supprimer ou régénérer l’accès déconnecte les examinateurs. Le cookie de la connexion Instagram est désormais signé.
- Bouton « Se connecter avec Instagram » dans « Ajouter un compte » : connexion officielle Instagram (Instagram Business Login) avec les autorisations profil et statistiques (les commentaires viendront avec leur boîte de réception, une fois l’application validée par Meta), échange du code contre un token de 60 jours et première actualisation du compte. Nouveaux réglages `INSTAGRAM_APP_ID` et `INSTAGRAM_APP_SECRET`. Coller un token reste possible.
- Page publique « Politique de confidentialité » (`/confidentialite`), lisible sans connexion, demandée par Meta pour la validation de l’application. Les pages de l’outil passent dans un groupe de routes `(app)` (adresses inchangées). Supprimer un compte efface désormais aussi ses rapports, son historique mensuel et ses alertes.
- Mode de simulation locale pour tester le parcours d’envoi sans expédier d’e-mail.
- Copie interne invisible envoyée séparément avec un objet dédié.
- Taux d’engagement par post ((Interactions des posts publiés sur la période ÷ Nombre de ces posts ÷ Followers au total) × 100, hors stories) dans la vue d’ensemble, le PDF et les données de l’analyse IA, comparé à la période précédente en points.
- Renouvellement automatique des tokens Instagram (vérification toutes les 12 h, renouvellement dès qu’un token a 7 jours) avec une notification dans l’application.
- Page « Envoi des rapports » : préparation en un clic des rapports de tous les comptes (statistiques, analyse IA, vignettes intégrées), aperçu du PDF, modification du rapport (analyse) et de l’e-mail (destinataire, objet, message), envoi compte par compte ou groupé, renvoi d’un rapport déjà envoyé, récapitulatif unique des envois à l’adresse de copie interne (au lieu d’une copie de chaque rapport) avec suivi par compte (prêt, à vérifier, erreur, envoyé) et historique par mois.
- Préparation automatique des rapports du mois écoulé le 2 du mois à 8 h (heure de Paris), rattrapée jusqu’au 14 si le serveur était arrêté et reprise après un redémarrage, avec un e-mail « rapports prêts à relire » à l’adresse de copie interne et un bandeau sur le tableau de bord tant que des rapports restent à envoyer. Aucun rapport n’est envoyé aux clients sans validation.
- Vue d’ensemble d’un compte : bloc « À poster » (la semaine, les posts du calendrier avec heure, format et statut, le prochain à publier, flèches pour changer de semaine), carte « Followers gagnés » depuis le début du mois, boutons Calendrier éditorial et Publication en haut de page, pleine largeur.
- Nouvelle page « Accueil » : alertes sur tous les comptes, vérifiés automatiquement toutes les 6 h ou à la demande. Post au-dessus (≈ 2× les vues habituelles) ou en dessous (≈ −60 %) de la moyenne du compte, aucune publication depuis 10 jours, vues ou couverture des 7 derniers jours en baisse de 30 % ou plus, token expiré, bientôt expiré ou accès bloqué. Chaque alerte peut être masquée et renvoie vers le post, les statistiques du compte ou les paramètres des comptes ; carte des rapports du mois à envoyer.

### Changed

- Statistiques : un seul bouton « Période » ouvre un calendrier (1er tap la date de début, 2e tap la date de fin) avec des raccourcis (Ce mois-ci, Mois dernier, 7 et 30 derniers jours) ; la période exacte s’affiche à côté de « Vue d’ensemble » et de « Top contenus ». Les boutons Aperçu, E-mail et PDF de cette page sont retirés, avec leurs routes : les rapports se font dans l’onglet Rapports. Vue d’ensemble d’un compte : alertes avant les chiffres, actualisation par une flèche à côté de la date, boutons vers les autres onglets retirés. Rapports d’un compte : tous les mois s’affichent à la suite (le plus récent en haut), sans sélecteur de mois, chacun avec Aperçu, Télécharger, Modifier et Envoyer.
- « Followers au total » (écran et PDF) donne le nombre à la fin de la période choisie, et non plus le nombre actuel : Meta ne donnant que le nombre actuel, on retire les abonnements et rajoute les désabonnements survenus depuis (métrique follows_and_unfollows). Si Meta ne les donne pas, le nombre actuel est affiché avec la mention « historique indisponible ». Le taux d’engagement utilise ce même nombre.

- La photo de profil Instagram et le nom du compte apparaissent en tête de chaque page d’un compte (vue d’ensemble, statistiques, calendrier éditorial, publication, rapports), ainsi que dans le sélecteur de compte et les cartes de « Paramètres comptes » (redemandée à Instagram et gardée quelques heures, car ses liens expirent ; icône par défaut pour les comptes de démonstration).
- Publications récentes (vue d’ensemble d’un compte) : date de publication au lieu de « il y a … jours », et présentation calquée sur Instagram : vues sur l’image (icône lecture pour les Reels), puis j’aime, commentaires et partages à gauche et enregistrements à droite, avec la police et le format de nombres d’Instagram (au lieu des seules interactions totales). L’API de Meta ne fournit pas le nombre de republications.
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
