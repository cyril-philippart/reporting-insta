"use client";
/* eslint-disable @next/next/no-img-element -- Instagram profile pictures, through a redirect that keeps their URL fresh. */

import { useState } from "react";
import { Camera } from "lucide-react";

/**
 * The account's Instagram profile picture; the pink camera when it has none (demo accounts)
 * or while Instagram cannot be reached.
 */
export function AccountAvatar({ accountId, className, iconSize }: { accountId: string; className: string; iconSize: number }) {
  const [failed, setFailed] = useState(false);
  if (failed)
    return (
      <span className={`grid shrink-0 place-items-center rounded-full bg-[#f7e9f0] text-[#c52b72] ${className}`}>
        <Camera size={iconSize} />
      </span>
    );
  return (
    <img
      src={`/api/accounts/${encodeURIComponent(accountId)}/picture`}
      alt=""
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-full bg-[#f7e9f0] object-cover ring-1 ring-black/5 ${className}`}
    />
  );
}

/** Header of an account's pages: its picture and name, then the page title and what it is for. */
export function AccountTitle({ account, title, subtitle }: { account: { id: string; username: string }; title: string; subtitle: string }) {
  return (
    <div className="flex min-w-0 items-center gap-4">
      <AccountAvatar accountId={account.id} className="size-14" iconSize={24} />
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-[#536074]">@{account.username}</p>
        <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
        <p className="mt-1 text-sm text-[#687386]">{subtitle}</p>
      </div>
    </div>
  );
}
