import { Link } from "wouter";
import { ChevronRight, Shield, MapPin, Globe, Sparkles } from "lucide-react";
import wordmark from "@assets/Wordmark_Transparent_1778300747197.png";
import logomark from "@assets/Logomark_Transparent_1778300747196.png";

export default function Landing() {
  return (
    <div className="min-h-[100dvh] bg-background text-foreground font-sans flex flex-col selection:bg-primary/25 selection:text-primary">

      {/* Subtle radial glow at top */}
      <div
        className="fixed inset-0 pointer-events-none z-0"
        style={{
          background: "radial-gradient(ellipse 80% 40% at 50% -10%, rgba(220,166,121,0.07) 0%, transparent 70%)",
        }}
      />

      {/* Nav */}
      <header className="sticky top-0 z-50 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <img src={wordmark} alt="WanderOps" className="h-8 w-auto" />

          <nav className="hidden md:flex items-center gap-8 text-sm text-muted-foreground font-sans">
            <a href="#services" className="hover:text-foreground transition-colors">Services</a>
            <a href="#advisors" className="hover:text-foreground transition-colors">Advisors</a>
            <a href="#how" className="hover:text-foreground transition-colors">How It Works</a>
          </nav>

          <div className="flex items-center gap-4">
            <Link href="/sign-in" className="text-sm text-muted-foreground hover:text-foreground transition-colors font-sans">
              Sign In
            </Link>
            <Link
              href="/sign-up"
              className="bg-primary text-primary-foreground px-5 py-2 rounded-full text-sm font-semibold hover:opacity-90 transition-opacity flex items-center gap-2 font-sans"
              style={{ boxShadow: "var(--shadow-glow-primary-sm)" }}
            >
              Begin Your Journey <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <main className="relative z-10 flex-1">
        <section className="pt-28 pb-24 px-6">
          <div className="max-w-5xl mx-auto text-center">
            <div className="inline-flex items-center gap-2 border border-border rounded-full px-4 py-1.5 mb-10 bg-card/50">
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
              <span className="font-mono text-xs text-muted-foreground tracking-widest uppercase">
                Private Concierge Intelligence
              </span>
            </div>

            <h1 className="font-serif font-semibold text-6xl md:text-8xl text-foreground leading-[1.05] tracking-tight mb-8">
              The World's Most{" "}
              <span className="text-primary not-italic">Precise</span>
              <br />Travel Intelligence
            </h1>

            <p className="font-sans text-lg md:text-xl text-muted-foreground max-w-2xl mx-auto font-light leading-relaxed mb-10">
              A discreet platform for elite travel advisors. Craft flawless itineraries, coordinate participants, and manage every expedition with quiet authority.
            </p>

            <div className="flex items-center justify-center gap-4 flex-wrap">
              <Link
                href="/sign-up"
                className="bg-primary text-primary-foreground px-8 py-3.5 rounded-full text-sm font-semibold hover:opacity-90 transition-opacity flex items-center gap-2 font-sans"
                style={{ boxShadow: "var(--shadow-glow-primary)" }}
              >
                Request Access <ChevronRight className="w-4 h-4" />
              </Link>
              <a
                href="#services"
                className="border border-border text-foreground px-8 py-3.5 rounded-full text-sm font-medium hover:border-primary/40 hover:text-primary/90 transition-colors font-sans"
              >
                Explore Services
              </a>
            </div>
          </div>
        </section>

        {/* Proof bar */}
        <section className="border-y border-border bg-card/60 py-10">
          <div className="max-w-7xl mx-auto px-6 text-center">
            <p className="font-mono text-xs text-muted-foreground/60 uppercase tracking-widest mb-8">
              Trusted by advisors serving 2,400+ private expeditions
            </p>
            <div className="flex flex-wrap justify-center gap-12 md:gap-20 opacity-25">
              <span className="font-serif font-semibold text-xl tracking-widest">ATLAS</span>
              <span className="font-serif font-semibold text-xl tracking-widest">MERIDIAN</span>
              <span className="font-serif font-semibold text-xl tracking-widest">EQUINOX</span>
              <span className="font-serif font-semibold text-xl tracking-widest">VANGUARD</span>
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="services" className="py-32 px-6">
          <div className="max-w-7xl mx-auto">
            <div className="mb-20">
              <h2 className="font-serif font-semibold text-4xl md:text-5xl text-foreground mb-4">
                Refined Operations
              </h2>
              <p className="font-sans text-muted-foreground text-lg font-light max-w-xl leading-relaxed">
                The rigor of a global operations center with the elegance of a private members' club.
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-5">
              {[
                {
                  icon: Shield,
                  title: "Secure Client Vaults",
                  desc: "Discreet profiling and preference management. Encrypted, organized, and instantly accessible when you need it most.",
                  accent: "#9e88c8",
                },
                {
                  icon: MapPin,
                  title: "Precision Routing",
                  desc: "Real-time itinerary intelligence. Avoid disruptions with predictive logistics and elegantly structured alternatives.",
                  accent: "#dca679",
                },
                {
                  icon: Globe,
                  title: "Global Network Access",
                  desc: "Direct lines to on-the-ground partners worldwide. Curated access to the people who make the extraordinary happen.",
                  accent: "#56a1af",
                },
              ].map(({ icon: Icon, title, desc, accent }) => (
                <div
                  key={title}
                  className="bg-card border border-border p-8 group hover:border-border/80 transition-all rounded-md relative overflow-hidden"
                >
                  <div
                    className="absolute top-0 right-0 w-32 h-32 -mr-16 -mt-16 rounded-full blur-3xl opacity-20 transition-opacity group-hover:opacity-40 duration-700"
                    style={{ backgroundColor: accent }}
                  />
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center mb-6 transition-colors shrink-0"
                    style={{ backgroundColor: `${accent}18`, border: `1px solid ${accent}30`, color: accent }}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <h3 className="font-sans font-semibold text-base text-foreground mb-3">{title}</h3>
                  <p className="font-sans text-muted-foreground text-sm leading-relaxed font-light">{desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Stats */}
        <section className="border-y border-border bg-card/60 py-16 px-6">
          <div className="max-w-7xl mx-auto">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 text-center">
              {[
                { value: "2,400+", label: "Expeditions Coordinated", color: "#dca679" },
                { value: "147", label: "Elite Advisors", color: "#9e88c8" },
                { value: "98.2%", label: "Brief Accuracy", color: "#56a1af" },
              ].map(({ value, label, color }) => (
                <div key={label}>
                  <div className="font-serif font-semibold text-5xl mb-2" style={{ color }}>{value}</div>
                  <div className="font-mono text-xs text-muted-foreground/70 uppercase tracking-widest">{label}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="py-32 px-6">
          <div className="max-w-7xl mx-auto">
            <div className="text-center mb-20">
              <h2 className="font-serif font-semibold text-4xl md:text-5xl text-foreground mb-4">
                The Methodology
              </h2>
              <div className="w-px h-12 bg-border mx-auto mt-4" />
            </div>

            <div className="grid md:grid-cols-3 gap-12 relative">
              <div className="hidden md:block absolute top-5 left-[16%] right-[16%] h-px bg-border" />
              {[
                { n: "01", title: "Brief", desc: "Securely log client parameters, preferences, and expedition requirements." },
                { n: "02", title: "Architect", desc: "Platform aligns global assets and constructs an ideal, optimised routing." },
                { n: "03", title: "Deploy", desc: "Dynamic itineraries delivered with real-time coordination and overwatch.", highlight: true },
              ].map(({ n, title, desc, highlight }) => (
                <div key={n} className="relative flex flex-col items-center text-center">
                  <div
                    className={`w-10 h-10 rounded-full bg-background flex items-center justify-center mb-6 font-mono text-sm font-medium transition-all ${
                      highlight
                        ? "border-primary text-primary"
                        : "border-border text-muted-foreground border"
                    }`}
                    style={highlight ? { border: "1px solid", borderColor: "#dca679", boxShadow: "var(--shadow-glow-primary-sm)" } : {}}
                  >
                    {n}
                  </div>
                  <h3 className="font-sans font-semibold text-foreground mb-2">{title}</h3>
                  <p className="font-sans text-muted-foreground text-sm font-light leading-relaxed">{desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA Banner */}
        <section className="pb-24 px-6">
          <div className="max-w-3xl mx-auto text-center">
            <div
              className="border border-border bg-card p-12 rounded-lg relative overflow-hidden"
              style={{ boxShadow: "inset 0 0 60px rgba(220,166,121,0.04)" }}
            >
              <div className="absolute inset-0 pointer-events-none" style={{ background: "radial-gradient(ellipse 60% 50% at 50% 0%, rgba(220,166,121,0.06) 0%, transparent 70%)" }} />
              <div className="relative z-10">
                <Sparkles className="w-7 h-7 text-primary mx-auto mb-6 opacity-80" />
                <h2 className="font-serif font-semibold text-3xl md:text-4xl text-foreground mb-4">
                  Ready to elevate your practice?
                </h2>
                <p className="font-sans text-muted-foreground font-light mb-8 leading-relaxed">
                  Join a curated community of elite travel advisors.
                </p>
                <Link
                  href="/sign-up"
                  className="inline-flex items-center gap-2 bg-primary text-primary-foreground px-8 py-3.5 rounded-full text-sm font-semibold hover:opacity-90 transition-opacity font-sans"
                  style={{ boxShadow: "var(--shadow-glow-primary)" }}
                >
                  Request Access <ChevronRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="relative z-10 border-t border-border py-10 px-6">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-6">
          <img src={logomark} alt="WanderOps" className="h-7 w-auto opacity-80" />
          <div className="flex gap-8 text-xs font-mono text-muted-foreground/60 uppercase tracking-widest">
            <a href="#" className="hover:text-foreground transition-colors">Privacy</a>
            <a href="#" className="hover:text-foreground transition-colors">Terms</a>
            <a href="#" className="hover:text-foreground transition-colors">Security</a>
          </div>
          <p className="text-xs font-sans text-muted-foreground/50">
            © {new Date().getFullYear()} WanderOps. Every detail, every connection.
          </p>
        </div>
      </footer>
    </div>
  );
}
