"use client";
import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="panel mx-auto mt-10 max-w-xl p-8">
      <h1>This page could not load</h1>
      <p className="mt-2 text-muted">Policy Lab could not read its database. Your data has not changed. If this keeps happening, check that DATABASE_URL is set and that the Supabase project is running.</p>
      <button className="btn btn-primary mt-5" onClick={() => retry()}>Try again</button>
    </div>
  );
}
