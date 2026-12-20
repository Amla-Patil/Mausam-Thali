import { createContext, useContext, useRef, useEffect } from "react";
import { paths } from "./icons";
import { labs } from "./data";
export const Context = createContext(null);
export const useApp = () => useContext(Context);
export function Icon({ name, size = 21 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function Link({ to, children }) {
  const { go } = useApp();
  return (
    <button type="button" className="link" onClick={() => go(to)}>
      {children} →
    </button>
  );
}
export function Chip({ name }) {
  const status = useApp().results.byName[name];
  return (
    <span aria-live="polite" className={"chip " + status}>
      {status}
    </span>
  );
}
export const specialist = (i, results) =>
  labs[i][0] === "LDL" && results.byName.LDL === "Low"
    ? "General physician"
    : labs[i][5];
export function Warning() {
  const { results, numbers, page } = useApp();
  if (!results.serious.length) return null;
  return (
    <section role="alert" className="danger stack">
      <h2>Please see a doctor soon</h2>
      {results.serious.map((i) => (
        <b key={i}>
          {labs[i][0]} · {results.stopValues[i] ?? numbers[i]} {labs[i][1]} ·{" "}
          {specialist(i, results)}
        </b>
      ))}
      <p>
        Plans are paused. For real results, contact a clinician promptly. For
        low glucose, seek immediate help. For fainting, confusion, chest pain or
        severe breathlessness, seek emergency care now.
      </p>
      <div className="row">
        {page !== "Doctors" && <Link to="Doctors">See specialists</Link>}
        {page !== "Report" && <Link to="Report">Check values</Link>}
      </div>
    </section>
  );
}
export function Modal() {
  const { modal, setModal } = useApp();
  const ref = useRef(null);
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-title"
      onCancel={() => setModal(null)}
    >
      <div className="stack">
        <h2 id="modal-title">{modal.title}</h2>
        <p>{modal.body}</p>
        {modal.action && (
          <button
            className="danger"
            onClick={() => {
              setModal(null);
              modal.action();
            }}
          >
            {modal.button || "Delete my data"}
          </button>
        )}
        <button onClick={() => setModal(null)}>Close</button>
      </div>
    </dialog>
  );
}
