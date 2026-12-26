"use client";
export default function ErrorView({ reset }: { reset: () => void }) {
  return (
    <main className="narrow">
      <h1>Page unavailable</h1>
      <button onClick={reset}>Try again</button>
    </main>
  );
}
