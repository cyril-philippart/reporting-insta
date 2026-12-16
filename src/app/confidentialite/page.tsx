import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Politique de confidentialité · CYNES Reporting",
  description: "Comment CYNES Reporting utilise et protège les données des comptes Instagram suivis.",
};

/**
 * Public page (no login): Meta's reviewers and the clients must be able to read it.
 */
const PUBLISHER = {
  name: "Madame Ines Philippart EI, Agence CYNES",
  address: "46 rue de Sèvres, bâtiment A4, 92410 Ville-d’Avray",
  siret: "850 933 136 00044",
  email: "contact@cynes.fr",
};
const UPDATED = "16 décembre 2026";

export default function PrivacyPolicy() {
  return (
    <main className="min-h-screen bg-[#f4f6f8] px-5 py-10 text-[#172033] sm:py-16">
      <article className="mx-auto max-w-3xl border border-[#dfe3e8] bg-white px-6 py-8 sm:px-10 sm:py-12">
        <header className="mb-8 border-b border-[#e5e9ef] pb-6">
          <div className="mb-5 flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-md bg-[#172033] text-sm font-bold text-white">C</span>
            <span className="font-bold">CYNES Reporting</span>
          </div>
          <h1 className="text-2xl font-bold sm:text-3xl">Politique de confidentialité</h1>
          <p className="mt-2 text-sm text-[#687386]">Dernière mise à jour : {UPDATED}</p>
        </header>

        <div className="space-y-8 text-[15px] leading-relaxed text-[#3b4556] [&_h2]:mb-3 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:text-[#172033] [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1.5">
          <section>
            <h2>1. Qui sommes-nous ?</h2>
            <p>
              CYNES Reporting est un outil interne de {PUBLISHER.name} (SIRET {PUBLISHER.siret}), {PUBLISHER.address},
              responsable du traitement des données décrites ici. Pour toute question : <b>{PUBLISHER.email}</b>.
            </p>
          </section>

          <section>
            <h2>2. À quoi sert CYNES Reporting ?</h2>
            <p>
              L’agence gère la communication Instagram de ses clients. CYNES Reporting lui permet, pour les comptes
              Instagram professionnels de ces clients et avec leur accord :
            </p>
            <ul className="mt-3">
              <li>de suivre les statistiques du compte et de ses publications ;</li>
              <li>de préparer et d’envoyer au client un rapport mensuel de performances ;</li>
              <li>de signaler à l’agence les situations à surveiller (baisse de visibilité, absence de publication…) ;</li>
              <li>
                lorsque le client l’a autorisé, de consulter et de gérer les commentaires reçus (répondre, masquer), et de
                publier des contenus validés par le client.
              </li>
            </ul>
            <p className="mt-3">
              L’outil n’est utilisé que par l’équipe de l’agence. Il n’est pas proposé au public, et les abonnés des
              comptes n’ont pas à s’y connecter.
            </p>
          </section>

          <section>
            <h2>3. Quelles données utilisons-nous ?</h2>
            <p>Avec l’autorisation donnée par le titulaire du compte Instagram, via l’API officielle de Meta :</p>
            <ul className="mt-3">
              <li>
                <b>Informations du compte</b> : identifiant, nom d’utilisateur, nombre d’abonnés.
              </li>
              <li>
                <b>Publications du compte</b> : légende, type, date, lien et image de chaque publication.
              </li>
              <li>
                <b>Statistiques</b> : vues, couverture, interactions, nouveaux abonnés, visites du profil, clics sur le
                lien de la bio, pour le compte et pour chaque publication. Ces chiffres sont agrégés : ils ne permettent
                pas d’identifier les personnes qui ont vu ou aimé un contenu.
              </li>
              <li>
                <b>Commentaires</b>, si la gestion des commentaires est activée pour le compte : texte, date et nom
                d’utilisateur de l’auteur, uniquement pour y répondre ou les modérer au nom du client.
              </li>
              <li>
                <b>Jeton d’accès</b> fourni par Meta, qui permet à l’outil de lire ces données.
              </li>
            </ul>
            <p className="mt-3">Nous conservons aussi :</p>
            <ul className="mt-3">
              <li>l’adresse e-mail du client à laquelle le rapport mensuel est envoyé ;</li>
              <li>les rapports préparés et le texte d’analyse qui les accompagne ;</li>
              <li>un cookie de session, uniquement pour l’équipe de l’agence connectée à l’outil.</li>
            </ul>
          </section>

          <section>
            <h2>4. Pourquoi et sur quelle base ?</h2>
            <p>
              Ces données servent uniquement à réaliser la prestation de communication confiée par le client à l’agence
              (exécution du contrat). Nous ne vendons aucune donnée, nous ne les utilisons pas à des fins publicitaires et
              nous ne constituons aucun profil des abonnés des comptes suivis.
            </p>
          </section>

          <section>
            <h2>5. Avec qui sont-elles partagées ?</h2>
            <ul>
              <li>
                <b>Le client lui-même</b>, qui reçoit son rapport mensuel par e-mail.
              </li>
              <li>
                <b>IONOS</b> (7 place de la Gare, 57200 Sarreguemines, France), qui héberge le serveur de l’outil et sa base de données dans un centre de données situé en Espagne (Union européenne), et assure l’envoi des e-mails.
              </li>
              <li>
                <b>OpenAI</b>, pour rédiger un premier jet de l’analyse du rapport. Seuls lui sont transmis le nom du
                compte, les statistiques totales de la période et les performances des meilleures publications (type,
                vues, couverture, interactions). Aucune image, légende, aucun commentaire ni aucune adresse e-mail ne lui
                est envoyé. OpenAI étant situé aux États-Unis, ce transfert s’appuie sur les garanties prévues par le
                RGPD.
              </li>
            </ul>
            <p className="mt-3">Les données ne sont communiquées à aucun autre tiers.</p>
          </section>

          <section>
            <h2>6. Combien de temps sont-elles conservées ?</h2>
            <ul>
              <li>
                Le jeton d’accès, les statistiques et les rapports sont conservés tant que l’agence suit le compte pour le
                client, puis supprimés à la fin de la prestation ou sur simple demande.
              </li>
              <li>Les alertes sont supprimées automatiquement 60 jours après avoir été traitées.</li>
              <li>Les commentaires ne sont pas archivés : ils sont lus auprès de Meta au moment de leur consultation.</li>
            </ul>
          </section>

          <section>
            <h2>7. Comment sont-elles protégées ?</h2>
            <p>
              L’outil n’est accessible qu’à l’équipe de l’agence, par une connexion protégée par mot de passe et en HTTPS.
              Les jetons d’accès Instagram sont chiffrés (AES-256-GCM) dans la base de données et ne sont jamais
              réaffichés.
            </p>
          </section>

          <section>
            <h2>8. Vos droits</h2>
            <p>
              Conformément au RGPD, vous pouvez demander l’accès à vos données, leur rectification, leur suppression, la
              limitation de leur traitement ou vous y opposer, en écrivant à <b>{PUBLISHER.email}</b>. Si vous estimez que
              vos droits ne sont pas respectés, vous pouvez adresser une réclamation à la CNIL (www.cnil.fr).
            </p>
          </section>

          <section id="suppression">
            <h2>9. Supprimer vos données</h2>
            <p>Le titulaire d’un compte Instagram suivi peut à tout moment :</p>
            <ul className="mt-3">
              <li>
                <b>retirer l’accès de l’outil</b> depuis l’application Instagram : Paramètres, puis « Sites web et
                applications », puis retirer « CYNES Reporting-IG » ;
              </li>
              <li>
                <b>demander la suppression de toutes les données</b> le concernant (jeton, statistiques, rapports, adresse
                e-mail) en écrivant à <b>{PUBLISHER.email}</b>. La suppression est effectuée sous 30 jours et confirmée
                par e-mail.
              </li>
            </ul>
          </section>

          <section>
            <h2>10. Cookies</h2>
            <p>
              L’outil n’utilise qu’un cookie technique de session, indispensable pour que l’équipe de l’agence reste
              connectée. Il n’y a aucun cookie publicitaire ni de mesure d’audience.
            </p>
          </section>

          <section>
            <h2>11. Modifications</h2>
            <p>
              Cette politique peut évoluer, notamment lorsque de nouvelles fonctionnalités sont ajoutées. La date de
              dernière mise à jour figure en haut de cette page.
            </p>
          </section>
        </div>
      </article>
    </main>
  );
}
