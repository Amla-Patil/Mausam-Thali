export default function Exercise({ today }) {
  const [name, minutes, place, intensity, how] = today.routine;
  const advice = today.exercise;
  return (
    <section className="card stack" aria-labelledby="pmove">
      <div className="row">
        <h2 id="pmove">{name}</h2>
        <span className="chip">
          {advice?.paused ? "Paused" : place + " · " + intensity}
        </span>
      </div>
      {!advice?.paused && <p>{minutes} minutes</p>}
      <p>{how}</p>
      {advice?.warmUp && (
        <p>
          <strong>Warm-up:</strong> {advice.warmUp}
        </p>
      )}
      {advice?.coolDown && (
        <p>
          <strong>Cool-down:</strong> {advice.coolDown}
        </p>
      )}
      <h3>Why this today</h3>
      <ul>
        {advice?.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <small>Stop if you feel pain, dizziness or breathlessness.</small>
    </section>
  );
}
