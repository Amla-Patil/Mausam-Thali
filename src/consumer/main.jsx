import { createRoot } from "react-dom/client";
import { useState } from "react";
import { useAccount } from "../useAccount";
import { Kitchen } from "./Kitchen";
import logo from "../assets/logo.svg";
import art from "../assets/sun.svg";
import "../styles.css";
import "../seasons.css";
import "./style.css";

function Home() {
  const account = useAccount();
  const [message, setMessage] = useState("");
  async function start(action) {
    try {
      setMessage(await account.login(action));
    } catch {
      setMessage("Unable to open secure sign-in. Try again.");
    }
  }
  if (account.loading)
    return <main role="status">Verifying your sign-in…</main>;
  if (account.user) return <Kitchen key={account.revision} account={account} />;
  return (
    <main className="entry">
      <section className="cover">
        <div className="brand">
          <img src={logo} alt="" width="44" />
          Mausam Thali
        </div>
        <h1>
          From your market
          <br />
          to your table.
        </h1>
        <p>
          Plan a week around the weather, your household and what you like to
          cook.
        </p>
        <img className="hills" src={art} alt="" />
      </section>
      <section className="welcome">
        <div className="eyebrow">Your personal kitchen</div>
        <h2>Welcome</h2>
        <p>
          Sign in to plan your meals, keep a shopping list and return to your
          saved week.
        </p>
        {account.configured && account.connected ? (
          <>
            <button className="primary" onClick={() => start("login")}>
              Sign in
            </button>
            <button onClick={() => start("signup")}>Create account</button>
            <button className="link" onClick={() => start("recover")}>
              Forgot password?
            </button>
          </>
        ) : (
          <p role="alert">
            Secure sign-in is unavailable. Check your connection or try again
            later.
          </p>
        )}
        <div role="status">{message || account.notice}</div>
        <small>
          Reports are optional. This service does not diagnose conditions or
          replace professional care.
        </small>
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")).render(<Home />);
