"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Camera, Check, CircleAlert, CircleCheck, Copy, FlaskConical, KeyRound, LoaderCircle, Mail, Pencil, Plus, ShieldCheck, Trash2, X } from "lucide-react";
import { apiFetch } from "./api-fetch";
import { useShell, type ManagedAccount } from "./app-shell";

/** Instagram accounts followed by the agency, with the address their monthly report goes to. */
export function AccountSettings() {
  const { accounts, ready, refreshAccounts, role } = useShell();
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Back from Instagram: /parametres?instagram=connected&username=… or ?instagram=error&message=…
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get("instagram");
    if (!result) return;
    const timer = window.setTimeout(() => {
      // Cleared here, not before: React runs this effect twice in development.
      window.history.replaceState(null, "", window.location.pathname);
      setNotice(
        result === "connected"
          ? { ok: true, text: `@${params.get("username") ?? "compte"} est connecté. Ses statistiques arrivent dans un instant.` }
          : { ok: false, text: params.get("message") ?? "Le compte n’a pas pu être connecté." },
      );
      if (result === "connected") void refreshAccounts();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refreshAccounts]);

  async function updateEmail(id: string, value: string) {
    const response = await apiFetch("/api/accounts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, email: value }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "Impossible de modifier l’adresse.");
    await refreshAccounts();
  }

  async function remove(account: ManagedAccount) {
    if (!confirm(`Supprimer @${account.username} ?\n\nSon token, ses rapports, son historique et ses alertes seront définitivement effacés.`)) return;
    await apiFetch("/api/accounts", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: account.id }),
    });
    await refreshAccounts();
  }

  return (
    <>
      <div className="mb-6 flex flex-col items-start gap-4">
        <h1 className="text-2xl font-bold sm:text-3xl">Paramètres comptes</h1>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="flex h-10 w-full items-center justify-center gap-2 bg-[#172033] px-4 text-sm font-semibold text-white hover:bg-[#273550] sm:w-auto"
        >
          <Plus size={16} />
          Ajouter un compte
        </button>
      </div>
      {notice && (
        <div
          role="status"
          className={`mb-4 flex items-start gap-3 border px-4 py-3 text-sm ${
            notice.ok ? "border-[#b7e0c6] bg-[#eef8f2] text-[#1f6b41]" : "border-[#f3c9bf] bg-[#fdf1ee] text-[#a82c35]"
          }`}
        >
          {notice.ok ? <CircleCheck size={18} className="mt-px shrink-0" /> : <CircleAlert size={18} className="mt-px shrink-0" />}
          <span className="flex-1">{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Fermer le message" className="shrink-0 opacity-70 hover:opacity-100">
            <X size={16} />
          </button>
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {!ready ? (
          <div className="grid min-h-40 place-items-center border border-[#dfe3e8] bg-white md:col-span-2 xl:col-span-3">
            <LoaderCircle className="animate-spin text-[#238bd0]" />
          </div>
        ) : accounts.length ? (
          accounts.map((account) => (
            <ManagedAccountCard key={account.id} account={account} onEmailChange={updateEmail} onDelete={() => remove(account)} />
          ))
        ) : (
          <div className="border border-dashed border-[#cfd5dd] bg-white py-10 text-center text-sm text-[#687386] md:col-span-2 xl:col-span-3">
            Aucun compte configuré
          </div>
        )}
      </div>
      {role === "admin" && ready && <ReviewerAccessPanel />}
      {role === "admin" && process.env.NODE_ENV !== "production" && ready && (
        <DemoAccounts hasDemo={accounts.some((account) => account.id.startsWith("demo_"))} />
      )}
      {adding && (
        <AddAccountDialog
          allowToken={role === "admin"}
          onClose={() => setAdding(false)}
          onAdded={async () => {
            setAdding(false);
            await refreshAccounts();
          }}
        />
      )}
    </>
  );
}

type ReviewerAccess = { createdAt: string } | null;

/**
 * A separate password for Meta's App Review team: it only sees the test accounts it connects itself,
 * and can neither send e-mails nor see the agency's clients. Delete it once the review is over.
 */
function ReviewerAccessPanel() {
  const [access, setAccess] = useState<ReviewerAccess | undefined>(undefined);
  const [password, setPassword] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    apiFetch("/api/reviewer-access")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((data: { access: ReviewerAccess }) => setAccess(data.access))
      .catch(() => setError("Impossible de lire l’accès examinateur."));
  }, []);

  async function create() {
    if (access && !confirm("Générer un nouveau mot de passe ?\n\nL’ancien ne fonctionnera plus et les examinateurs connectés seront déconnectés.")) return;
    setBusy(true);
    setError("");
    try {
      const response = await apiFetch("/api/reviewer-access", { method: "POST" });
      if (!response.ok) throw new Error();
      const data = (await response.json()) as { password: string; createdAt: string };
      setAccess({ createdAt: data.createdAt });
      setPassword(data.password);
      setCopied(false);
    } catch {
      setError("Impossible de créer l’accès examinateur.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm("Supprimer l’accès examinateur ?\n\nLes examinateurs connectés seront déconnectés. Leurs comptes de test restent ici jusqu’à ce que vous les supprimiez.")) return;
    setBusy(true);
    setError("");
    try {
      const response = await apiFetch("/api/reviewer-access", { method: "DELETE" });
      if (!response.ok) throw new Error();
      setAccess(null);
      setPassword("");
    } catch {
      setError("Impossible de supprimer l’accès examinateur.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
    } catch {
      /* Clipboard unavailable: the password stays on screen to copy by hand. */
    }
  }

  return (
    <div className="mt-8 border border-[#dfe3e8] bg-white p-5">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <ShieldCheck size={16} className="text-[#238bd0]" />
        Accès examinateur Meta
        {access && <span className="rounded-full bg-[#eef8f2] px-2 py-0.5 text-[11px] font-medium text-[#1f6b41]">actif</span>}
      </div>
      <p className="mt-2 max-w-2xl text-sm text-[#687386]">
        Un mot de passe séparé à donner à l’équipe de Meta pour l’examen de l’application. Avec lui, on ne voit que les
        comptes Instagram de test connectés avec cet accès : ni vos clients, ni les rapports, ni l’envoi d’e-mails.
        Supprimez-le une fois l’examen terminé.
      </p>
      {access && (
        <p className="mt-2 text-xs text-[#687386]">
          Créé le {new Date(access.createdAt).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })}
        </p>
      )}
      {password && (
        <div className="mt-4 border border-[#b7e0c6] bg-[#eef8f2] p-3">
          <p className="text-xs font-semibold text-[#1f6b41]">Copiez-le maintenant : il ne sera plus jamais affiché.</p>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
            <code className="select-all break-all bg-white px-3 py-2 font-mono text-sm text-[#172033]">{password}</code>
            <button
              type="button"
              onClick={copy}
              className="flex h-9 items-center justify-center gap-2 border border-[#cfd5dd] bg-white px-3 text-sm font-semibold hover:bg-[#f5f7fa]"
            >
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? "Copié" : "Copier"}
            </button>
          </div>
        </div>
      )}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          disabled={busy || access === undefined}
          onClick={create}
          className="flex h-10 items-center justify-center gap-2 border border-[#cfd5dd] px-4 text-sm font-semibold hover:bg-[#f5f7fa] disabled:opacity-60"
        >
          {busy ? <LoaderCircle size={16} className="animate-spin" /> : <KeyRound size={16} />}
          {access ? "Générer un nouveau mot de passe" : "Créer l’accès examinateur"}
        </button>
        {access && (
          <button
            type="button"
            disabled={busy}
            onClick={remove}
            className="flex h-10 items-center justify-center gap-2 border border-[#cfd5dd] px-4 text-sm font-semibold text-[#b42318] hover:bg-[#fef3f2] disabled:opacity-60"
          >
            <Trash2 size={16} />
            Supprimer l’accès
          </button>
        )}
      </div>
      {error && <p className="mt-3 text-sm text-[#b42318]">{error}</p>}
    </div>
  );
}

/** Local development only: fictitious accounts to try the interface with several clients. */
function DemoAccounts({ hasDemo }: { hasDemo: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(action: "add" | "remove") {
    setBusy(true);
    setError("");
    try {
      const response = await apiFetch("/api/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? "Action impossible.");
      // Accounts, alerts and badges all change: reloading is the simplest way to show everything.
      window.location.reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Action impossible.");
      setBusy(false);
    }
  }

  return (
    <div className="mt-8 border border-dashed border-[#cfd5dd] bg-white p-5">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <FlaskConical size={16} className="text-[#238bd0]" />
        Comptes de démonstration
        <span className="rounded-full bg-[#eef1f5] px-2 py-0.5 text-[11px] font-medium text-[#687386]">local uniquement</span>
      </div>
      <p className="mt-2 max-w-2xl text-sm text-[#687386]">
        Trois comptes fictifs (boulangerie, salle de sport, restaurant) avec des statistiques inventées et des alertes
        variées. Aucun e-mail n’est jamais envoyé pour ces comptes.
      </p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          disabled={busy}
          onClick={() => run("add")}
          className="flex h-10 items-center justify-center gap-2 border border-[#cfd5dd] px-4 text-sm font-semibold hover:bg-[#f5f7fa] disabled:opacity-60"
        >
          {busy ? <LoaderCircle size={16} className="animate-spin" /> : <Plus size={16} />}
          {hasDemo ? "Régénérer les comptes de démo" : "Ajouter les comptes de démo"}
        </button>
        {hasDemo && (
          <button
            type="button"
            disabled={busy}
            onClick={() => run("remove")}
            className="flex h-10 items-center justify-center gap-2 border border-[#cfd5dd] px-4 text-sm font-semibold text-[#b42318] hover:bg-[#fef3f2] disabled:opacity-60"
          >
            <Trash2 size={16} />
            Retirer les comptes de démo
          </button>
        )}
      </div>
      {error && <p className="mt-3 text-sm text-[#b42318]">{error}</p>}
    </div>
  );
}

/**
 * Connecting through Instagram is the normal way: the account owner signs in on instagram.com and
 * accepts the permissions. Pasting a token stays available as a fallback.
 * Closed with the cross, "Annuler" or Escape: a click beside it does nothing (a token may be half pasted).
 */
function AddAccountDialog({ allowToken, onClose, onAdded }: { allowToken: boolean; onClose: () => void; onAdded: () => Promise<void> }) {
  const [mode, setMode] = useState<"instagram" | "token">("instagram");
  const [token, setToken] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !loading) onClose();
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [loading, onClose]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setLoading(true);
    if (mode === "instagram") {
      // The server remembers the address, then hands over to Instagram's sign-in page: a full page
      // load through an API route, not a Next.js page, so the router cannot do it.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`/api/instagram/connect?${new URLSearchParams({ email })}`);
      return;
    }
    try {
      const response = await apiFetch("/api/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, email }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Impossible d’ajouter le compte.");
      await onAdded();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible d’ajouter le compte.");
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[#172033]/35 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="add-account-title" className="w-full max-w-md rounded-[6px] border border-[#dfe3e8] bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-[#e5e9ef] p-5">
          <div>
            <h2 id="add-account-title" className="text-lg font-bold">
              Ajouter un compte
            </h2>
            <p className="mt-1 text-sm text-[#687386]">
              {mode === "instagram"
                ? "Vous serez redirigé vers Instagram pour vous connecter au compte et autoriser CYNES Reporting."
                : "Le token est vérifié auprès de Meta, puis chiffré : il ne sera jamais réaffiché."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label="Fermer"
            className="grid size-8 shrink-0 place-items-center text-[#687386] hover:bg-[#f1f3f5] disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>
        <form onSubmit={submit} className="grid gap-4 p-5">
          <label className="text-xs font-semibold uppercase text-[#687386]">
            E-mail du destinataire des rapports
            <span className="relative mt-2 block">
              <Mail className="absolute left-3 top-3 text-[#687386]" size={16} />
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="h-10 w-full border border-[#cfd5dd] pl-10 pr-3 text-sm font-normal normal-case text-[#172033] outline-none focus:border-[#238bd0]"
                placeholder="client@entreprise.fr"
                autoFocus
                required
              />
            </span>
          </label>
          {mode === "token" && (
            <label className="text-xs font-semibold uppercase text-[#687386]">
              Token Instagram
              <input
                type="password"
                value={token}
                onChange={(event) => setToken(event.target.value)}
                className="mt-2 h-10 w-full border border-[#cfd5dd] px-3 text-sm font-normal normal-case text-[#172033] outline-none focus:border-[#238bd0]"
                placeholder="Token d’accès Instagram"
                autoComplete="new-password"
                required
              />
            </label>
          )}
          {error && <p className="text-sm text-[#a82c35]">{error}</p>}
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="h-10 px-4 text-sm font-semibold text-[#536074] hover:bg-[#f1f3f5] disabled:opacity-50"
            >
              Annuler
            </button>
            <button
              disabled={loading}
              className="flex h-10 items-center justify-center gap-2 bg-[#172033] px-5 text-sm font-semibold text-white hover:bg-[#273550] disabled:opacity-60"
            >
              {loading ? <LoaderCircle className="animate-spin" size={16} /> : mode === "instagram" ? <Camera size={16} /> : <Plus size={16} />}
              {mode === "instagram" ? (loading ? "Redirection…" : "Se connecter avec Instagram") : loading ? "Vérification…" : "Ajouter"}
            </button>
          </div>
          {allowToken && (
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setMode(mode === "instagram" ? "token" : "instagram");
                setError("");
              }}
              className="flex items-center justify-center gap-1.5 border-t border-[#e5e9ef] pt-4 text-xs font-semibold text-[#536074] hover:text-[#172033] disabled:opacity-50"
            >
              {mode === "instagram" ? (
                <>
                  <KeyRound size={14} />
                  J’ai déjà un token : le coller à la place
                </>
              ) : (
                <>
                  <ArrowRight size={14} />
                  Revenir à la connexion avec Instagram
                </>
              )}
            </button>
          )}
        </form>
      </div>
    </div>
  );
}

function ManagedAccountCard({
  account,
  onEmailChange,
  onDelete,
}: {
  account: ManagedAccount;
  onEmailChange: (id: string, email: string) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(!account.clientEmail);
  const [email, setEmail] = useState(account.clientEmail ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setSaving(true);
    setError("");
    try {
      await onEmailChange(account.id, email);
      setEditing(false);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Impossible de modifier l’adresse.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className="rounded-[6px] border border-[#dfe3e8] bg-white p-4">
      <div className="flex items-start gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-full bg-[#f7e9f0] text-[#c52b72]">
          <Camera size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <b className="block truncate text-sm">@{account.username}</b>
          <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#178153]">
            <Check size={12} />
            Token sécurisé
          </span>
          {account.reviewer && (
            <span className="ml-2 rounded-full bg-[#fff4e5] px-2 py-0.5 text-[11px] font-semibold text-[#8a4b00]">Compte de test Meta</span>
          )}
        </div>
        <button
          type="button"
          title="Supprimer"
          aria-label={`Supprimer @${account.username}`}
          className="grid size-8 shrink-0 place-items-center text-[#a82c35] hover:bg-red-50"
          onClick={onDelete}
        >
          <Trash2 size={16} />
        </button>
      </div>
      <div className="mt-4 border-t border-[#e5e9ef] pt-3">
        {editing ? (
          <div>
            <label className="text-[11px] font-semibold uppercase text-[#687386]">
              E-mail des rapports
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="mt-2 h-9 w-full border border-[#cfd5dd] bg-white px-3 text-sm font-normal normal-case text-[#172033] outline-none focus:border-[#238bd0]"
                placeholder="client@entreprise.fr"
              />
            </label>
            <div className="mt-2 flex justify-end gap-2">
              {account.clientEmail && (
                <button
                  type="button"
                  onClick={() => {
                    setEmail(account.clientEmail ?? "");
                    setEditing(false);
                    setError("");
                  }}
                  className="h-8 px-3 text-xs font-semibold text-[#687386] hover:bg-[#eef1f4]"
                >
                  Annuler
                </button>
              )}
              <button
                type="button"
                onClick={save}
                disabled={saving || !email}
                className="flex h-8 items-center gap-1.5 bg-[#172033] px-3 text-xs font-semibold text-white disabled:opacity-50"
              >
                {saving ? (
                  <LoaderCircle size={13} className="animate-spin" />
                ) : (
                  <Check size={13} />
                )}
                Enregistrer
              </button>
            </div>
            {error && <p className="mt-2 text-xs text-[#a82c35]">{error}</p>}
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Mail size={15} className="shrink-0 text-[#687386]" />
            <span className="min-w-0 flex-1 truncate text-sm text-[#384456]">
              {account.clientEmail}
            </span>
            <button
              type="button"
              title="Modifier l’adresse"
              onClick={() => setEditing(true)}
              className="grid size-8 shrink-0 place-items-center text-[#536074] hover:bg-[#eef1f4]"
            >
              <Pencil size={14} />
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
