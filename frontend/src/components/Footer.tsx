import { FiCompass, FiGithub, FiLinkedin } from "react-icons/fi";
import { FaXTwitter } from "react-icons/fa6";

export function Footer() {
  const year = new Date().getFullYear();

  const socialLinks = [
    {
      name: "GitHub",
      href: "https://github.com/Khan786-Aamir",
      ariaLabel: "GitHub profile of Aamir Khan",
      icon: FiGithub,
      hoverClass: "hover:text-white hover:border-cyan-400/60 hover:shadow-[0_0_20px_-4px_rgba(34,211,238,0.6)]",
    },
    {
      name: "LinkedIn",
      href: "https://www.linkedin.com/in/aamir-khan-278b71317",
      ariaLabel: "LinkedIn profile of Aamir Khan",
      icon: FiLinkedin,
      hoverClass: "hover:text-sky-400 hover:border-sky-400/60 hover:shadow-[0_0_20px_-4px_rgba(56,189,248,0.6)]",
    },
    {
      name: "X (Twitter)",
      href: "https://x.com/AamirKhan453200",
      ariaLabel: "X (Twitter) profile of Aamir Khan",
      icon: FaXTwitter,
      hoverClass: "hover:text-violet-300 hover:border-violet-400/60 hover:shadow-[0_0_20px_-4px_rgba(167,139,250,0.6)]",
    },
  ];

  return (
    <footer className="relative mt-auto border-t border-slate-200/80 dark:border-slate-800/80 bg-white/70 dark:bg-slate-950/80 backdrop-blur-xl">
      {/* Subtle top gradient border */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-500/60 to-transparent" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          {/* Left: Brand + Tagline */}
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 via-blue-500 to-violet-600 flex items-center justify-center shadow-lg shadow-cyan-500/20 shrink-0">
              <FiCompass className="text-white text-lg" />
            </div>
            <div>
              <div className="font-bold tracking-tight text-slate-900 dark:text-white text-sm">
                PathPilot{" "}
                <span className="bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-transparent">
                  AI
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Autonomous 3D Navigation Agent
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-500 mt-0.5">
                Built by Aamir Khan
              </p>
            </div>
          </div>

          {/* Right: Connect with me */}
          <div className="flex flex-col items-start sm:items-end gap-2.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Connect with me
            </span>
            <div className="flex items-center gap-2.5">
              {socialLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <a
                    key={item.name}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={item.ariaLabel}
                    title={item.name}
                    className={`w-10 h-10 rounded-xl bg-slate-100/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:-translate-y-1 transition-all duration-200 ${item.hoverClass}`}
                  >
                    <Icon className="text-base" />
                  </a>
                );
              })}
            </div>
          </div>
        </div>

        {/* Bottom Copyright Bar */}
        <div className="pt-4 border-t border-slate-200/70 dark:border-slate-800/70 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <p>© {year} PathPilot AI. Built with ❤️ by Aamir Khan.</p>
          <p className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
            Deterministic 3D Routing · FastAPI + React Three Fiber
          </p>
        </div>
      </div>
    </footer>
  );
}
