import { LoaderCircle } from "lucide-react";

export default function Loading() {
  return <div className="status-page" role="status"><LoaderCircle className="spin" />Loading workspace…</div>;
}
