"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { signOut } from "../app/login/actions";

/** Supabase keeps its session in a readable cookie; pages still check the user on the server. */
const hasSession = () =>
  document.cookie.split("; ").some((c) => c.startsWith("sb-") && c.includes("-auth-token"));

/** Header menu items that depend on being signed in (T-116). Keeps public pages static. */
export function AccountMenuItems() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => setSignedIn(hasSession()), []);
  return signedIn ? (
    <>
      <Link href="/account">My account</Link>
      <form action={signOut}>
        <button type="submit" className="rx-menu__signout">
          Sign out
        </button>
      </form>
    </>
  ) : (
    <Link href="/login">Seller login</Link>
  );
}

export function AccountButton() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => setSignedIn(hasSession()), []);
  return (
    <Link
      href={signedIn ? "/account" : "/login"}
      className="rx-btn rx-btn--secondary rx-header__login"
    >
      {signedIn ? "My account" : "Seller login"}
    </Link>
  );
}
