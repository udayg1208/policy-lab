import Link from "next/link";
export default function NotFound() {
  return (
    <div className="panel mx-auto mt-10 max-w-xl p-8">
      <h1>Page not found</h1>
      <p className="mt-2 text-muted">This policy, simulation or page does not exist. It may have been removed when the demo data was reset.</p>
      <Link href="/" className="btn btn-primary mt-5">Go to the dashboard</Link>
    </div>
  );
}
