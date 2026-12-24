# apps/web/components — React pieces

Screens are in `app/`; this folder holds the pieces they share. Top-level files are used
site-wide (header, footer, JSON-LD, info and legal page frames). Folders group pieces by
area, matching `app/` and `lib/`: `admin`, `apply`, `board`, `buyer`, `careers`, `cash`,
`counter`, `home`, `hub`, `labels`, `rider`, `seller`, `send`, and `ui` (buttons, banners and
other basic parts every screen can use).

A component that holds state or reacts to taps starts with `"use client"`; everything else
renders on the server. Text for screens lives in `lib/<area>/*-text.ts`, not in components.
