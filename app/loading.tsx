export default function Loading() {
  return (
    <div role="status" aria-label="Loading" className="animate-pulse">
      <div className="h-8 w-64 rounded bg-raised" />
      <div className="mt-3 h-4 w-96 max-w-full rounded bg-panel" />
      <div className="panel mt-8 h-48" />
      <div className="panel mt-5 h-72" />
    </div>
  );
}
