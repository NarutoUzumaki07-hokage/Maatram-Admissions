import Link from "next/link";
import { Brand } from "@/components/Brand";

export default function NotFound() {
  return (
    <main className="status-page">
      <Brand />
      <h1>Page not found</h1>
      <Link className="primary" href="/">Back to overview</Link>
    </main>
  );
}
