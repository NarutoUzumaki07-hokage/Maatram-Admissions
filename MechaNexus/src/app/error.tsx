"use client";

import { CircleAlert } from "lucide-react";

export default function WorkspaceError({ retry }: { retry: () => void }) {
  return (
    <main className="status-page">
      <CircleAlert size={36} />
      <h1>Couldn’t load your workspace</h1>
      <p>Check your connection or try again in a moment.</p>
      <button className="primary" onClick={retry}>Try again</button>
    </main>
  );
}
