import { Header } from "./components/Header";
import { HeroLeft } from "./components/HeroLeft";
import { LogoTicker } from "./components/LogoTicker";
import { Orbits } from "./components/Orbits";

export default function App() {
  return (
    <div className="app">
      <Header />

      <main className="hero">
        <HeroLeft />
        <div className="hero-right">
          <Orbits />
        </div>
      </main>

      <LogoTicker />
    </div>
  );
}
