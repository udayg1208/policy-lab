import type { Metadata } from "next";
import { headers } from "next/headers";
import { ConnectionCheck, CopyButton } from "@/components/forms";
import { PageHeader } from "@/components/ui";
import { originFrom } from "@/lib/base-url";

export const metadata: Metadata = { title: "Connect Claude" };
const PROMPTS = [
  "Create a Policy Lab policy for the Marketing team. The marketing director approves anything over ₹40,000, nothing over ₹2 lakh goes through, and gift cards are blocked. Then test it on the Q3 transactions.",
  "Which transactions did that policy block, and which rule blocked each one?",
  "Lower the approval threshold to ₹25,000 and show me what changes compared with the previous version.",
];
export default async function Connect() {
  const url = `${originFrom(await headers())}/api/mcp`;
  const protectedByToken = Boolean(process.env.MCP_ACCESS_TOKEN);
  return (
    <>
      <PageHeader title="Connect Claude">Claude works with the same policies and simulations you see here.</PageHeader>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section className="panel p-6">
          <h2>Server URL</h2>
          <div className="mt-3 flex gap-2"><input readOnly aria-label="MCP server URL" className="field min-w-0" value={url} /><CopyButton text={url} /></div>
          {protectedByToken && <p className="mt-2 text-sm text-muted">This server needs an access token. Add ?key= and your token to the end of the URL.</p>}
          <h2 className="mt-7">Add it to Claude</h2>
          <ol className="mt-2 list-decimal space-y-2 pl-5 marker:text-muted">
            <li>In Claude, open <a className="link" href="https://claude.ai/customize/connectors">Customize, then Connectors</a>.</li>
            <li>Select Add, then Add custom connector.</li>
            <li>Name it Policy Lab and paste the server URL. No sign-in is needed.</li>
            <li>Select Add, then turn on Policy Lab in a new chat.</li>
          </ol>
          <p className="mt-4 text-sm text-muted">On Team and Enterprise plans, an owner adds the connector in organization settings first.</p>
        </section>
        <section className="panel p-6"><h2>Try asking</h2><ul className="mt-3 grid gap-3">{PROMPTS.map((p) => <li key={p} className="rounded-lg bg-raised p-4"><p>{p}</p><div className="mt-3"><CopyButton text={p} /></div></li>)}</ul></section>
        <section className="panel p-6 lg:col-span-2"><h2>Is it working?</h2><p className="mb-4 text-muted">This sends a real request to the server URL and lists the tools it returns.</p><ConnectionCheck /></section>
      </div>
    </>
  );
}
