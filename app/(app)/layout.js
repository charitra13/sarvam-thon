import Link from "next/link";
import Nav from "../../components/Nav.js";
import { logoutAction } from "../login/actions.js";

export default function AppLayout({ children }) {
  return (
    <div className="shell">
      <aside className="binding">
        <Link href="/" className="brand">
          <span className="brand__auspice">॥ शुभ लाभ ॥</span>
          <span className="brand__mark foil">Munshi</span>
          <span className="brand__sub">har bill, hamesha</span>
        </Link>
        <Nav />
        <div className="binding__foot">
          <span>Track Desk Stationery</span>
          <form action={logoutAction}>
            <button
              type="submit"
              className="btn btn--ghost"
              style={{ color: "rgba(246, 226, 164, .82)", padding: 0, minHeight: "auto", fontSize: "inherit" }}
            >
              Sign out
            </button>
          </form>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
