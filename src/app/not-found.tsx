import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { ArrowRight } from "@/components/icons";

export default function NotFound() {
  return (
    <main>
      <SiteHeader right={<Link className="btn btn-primary btn-sm" href="/guard">Arm the guard</Link>} />
      <div className="container" style={{ paddingTop: 60, paddingBottom: 60 }}>
        <div className="panel" style={{ maxWidth: 620 }}>
          <div className="panel-body stack">
            <span className="pill pill-warn">404</span>
            <h1 style={{ fontSize: 30, letterSpacing: "-0.02em" }}>Nothing guarded here.</h1>
            <p className="dim">
              That room code does not exist in this store. Codes are six characters and they
              live as long as the server that issued them — unless you point the app at
              Postgres.
            </p>
            <div className="row">
              <Link className="btn btn-primary" href="/guard">
                Open the guard console
                <ArrowRight style={{ width: 15, height: 15 }} />
              </Link>
              <Link className="btn btn-ghost" href="/">
                Back to overview
              </Link>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
