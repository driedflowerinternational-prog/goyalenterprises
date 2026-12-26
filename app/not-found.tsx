import Link from "next/link";

export default function NotFound() {
  return (
    <section className="card">
      <p>This page does not exist.</p>
      <Link href="/">Back to the dashboard</Link>
    </section>
  );
}
