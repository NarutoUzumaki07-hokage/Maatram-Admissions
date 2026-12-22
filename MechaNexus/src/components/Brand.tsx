import campus from "@/app/campus.svg";

export function Brand() {
  return (
    <span className="brand">
      <svg aria-hidden="true" viewBox="0 0 48 38">
        <path fill="#1265df" d="M19 25 30 5q2-4 4 0l14 29H37L32 22 26 33q-2 4-4 0Z" />
        <path fill="#008c56" d="M0 34 14 5q2-4 4 0l11 20-3 8q-2 4-4 0l-6-11-5 12Z" />
        <path fill="#005950" d="M24 16 29 25 26 33q-2 4-4 0l-3-8Z" />
      </svg>
      <span>Mecha<span>Nexus</span></span>
    </span>
  );
}

export function Campus() {
  return <div aria-hidden="true" className="campus" style={{ backgroundImage: `url("${campus.src}")` }} />;
}
