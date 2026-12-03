import { BrandHeader } from "./brand-header";
import { CallForm } from "./call-form";

export default function Home() {
  return (
    <>
      <BrandHeader where="Runs on your own machine" />
      <main className="main">
        <section className="col">
          <h1 style={{ fontSize: 40, lineHeight: 1.15 }}>Brightwater Labs screening call</h1>
          <p className="lead">Answer five short questions about projects on your public GitHub. After the call, our team checks your answers against your public repos.</p>
          <CallForm />
        </section>
        <aside className="aside">
          <h2 style={{ fontSize: 20 }}>What to expect</h2>
          <p className="text">Five short questions about projects you built, the libraries they use and their main language.</p>
          <p className="text">The call runs in this browser tab. You need a microphone, not a phone number.</p>
          <p className="text">After the call, the hiring team checks your answers against your public GitHub and emails you.</p>
        </aside>
      </main>
    </>
  );
}
