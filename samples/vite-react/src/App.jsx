import { useState } from "react";

const FEATURES = [
  { title: "Select", body: "Draw a box; it snaps to the component beneath." },
  { title: "Describe", body: "Say the change in plain language." },
  { title: "Fixed", body: "The .jsx source is edited and HMR reloads." },
];

export default function App() {
  const [count, setCount] = useState(0);

  return (
    <main className="app">
      <p className="eyebrow">sample target · vite + react</p>
      <h1 className="title">Edit a running React app by pointing at it.</h1>
      <p className="lede">
        Redline reads each element's dev source location, so a selection here maps
        straight back to this component.
      </p>

      <button className="cta" onClick={() => setCount((c) => c + 1)}>
        Clicked {count} times
      </button>

      <section className="cards">
        {FEATURES.map((f) => (
          <article className="card" key={f.title}>
            <h2>{f.title}</h2>
            <p>{f.body}</p>
          </article>
        ))}
      </section>
    </main>
  );
}
